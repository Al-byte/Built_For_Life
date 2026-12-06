import { supabase } from './supabase-client.js';
import * as demo from './storage.js';
import { emptyProgressState } from './progress-defaults.js';

const sections = {
  'bfl-account-demo-v1': 'pathway',
  'bfl-progress-goals-prototype-v1': 'progress',
  'bfl-huddle-prototype-v1': 'huddle_practice',
  'bfl-faq-feedback-demo-v1': 'feedback_drafts',
  'lesson1': 'lesson1',
  'lesson2': 'lesson2'
};
const cache = new Map();
let weeklyTotals = [];

async function loadWeeklyTotals(ids) {
  const {data, error} = await supabase.from('current_week_goal_progress')
    .select('student_id,goal_id,unit,done,logged_today').in('student_id', ids);
  if (error) throw error;
  return data;
}

function applyWeeklyTotals(goals, id, totals) {
  for (const goal of goals) {
    const row = totals.find(r => r.student_id === id && r.goal_id === goal.id && r.unit === goal.unit);
    goal.done = Math.min(row?.done || 0, goal.target);
    goal.loggedToday = Boolean(row?.logged_today);
  }
}

// Refresh an open portal at a calendar boundary without disturbing form inputs.
export function watchGoalCalendar(groups, render) {
  if (!member || !enrollment) return;
  const format = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', dateStyle: 'short'});
  let day = format.format(new Date());
  let refreshing = false;
  async function refresh() {
    const current = format.format(new Date());
    if (day === current || refreshing || document.hidden || blocked) return;
    refreshing = true;
    try {
      const ids = [...groups.keys()];
      for (let i = 0; i < ids.length; i += 50) {
        const batch = ids.slice(i, i + 50);
        const totals = await loadWeeklyTotals(batch);
        for (const id of batch) applyWeeklyTotals(groups.get(id)(), id, totals);
        if (batch.includes(enrollment.id)) weeklyTotals = totals.filter(r => r.student_id === enrollment.id);
      }
      render();
      day = current;
    } catch { warn('Weekly progress could not be refreshed. Reload to see the current totals.'); }
    finally { refreshing = false; }
  }
  window.setInterval(refresh, 30000);
  document.addEventListener('visibilitychange', refresh);
}

export async function logGoalProgress(goal) {
  if (!member || !enrollment || blocked) return false;
  document.body.inert = true;
  try {
    const {data, error} = await supabase.rpc('log_goal_progress', {
      p_student: enrollment.id, p_goal: goal.id, p_unit: goal.unit, p_request: crypto.randomUUID()
    }).single();
    if (error) throw error;
    weeklyTotals = weeklyTotals.filter(r => r.goal_id !== goal.id || r.unit !== goal.unit);
    weeklyTotals.push({...data, student_id: enrollment.id, goal_id: goal.id, unit: goal.unit});
    applyWeeklyTotals([goal], enrollment.id, weeklyTotals);
    return true;
  } catch {
    blocked = true;
    warn('Progress could not be confirmed. Refresh before trying again.');
    return false;
  } finally { document.body.inert = false; }
}
export let member = null;
export let isStudent = false;
export let profile = null;
export let roles = [];
export let enrollment = null;
export const students = [];
export let enrollmentError = false;
let blocked = false;
let signingInToPortal = false;
export async function signInToPortal(credentials) {
  signingInToPortal = true;
  try {
    const { error } = await supabase.auth.signInWithPassword(credentials);
    if (error) throw error;
    location.replace(new URL('../../dashboard.html', import.meta.url));
  } finally {
    signingInToPortal = false;
  }
}
const badges = document.querySelectorAll('.bfl-avatar, .bfl-account-identity-badge');
const badgeKey = 'bfl-member-badge';

export function portalUrl(path, studentId = enrollment?.id) {
  const url = new URL(path, location.href);
  if (studentId) url.searchParams.set('student', studentId);
  return url;
}

async function loadStudents() {
  let cursor;
  do {
    let query = supabase.from('student_pathways').select('id,parent_id,student_name,student_username,pathway,program,created_at')
      .order('id').limit(200);
    query = isStudent ? query.eq('id', member.app_metadata.enrollment_id) : query.eq('parent_id', member.id);
    if (cursor) query = query.gt('id', cursor);
    const { data, error } = await query;
    if (error) throw error;
    students.push(...data);
    cursor = data.length === 200 ? data.at(-1).id : null;
  } while (cursor);
  students.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

function showBadge(initials) {
  for (const badge of badges) {
    badge.textContent = initials;
    if (!initials) {
      const icon = document.createElement('i');
      icon.className = 'bi bi-person';
      icon.setAttribute('aria-hidden', 'true');
      badge.append(icon);
    }
  }
}

export function memberName() {
  if (isStudent) return enrollment?.student_name || '';
  const metadata = member?.user_metadata;
  return [profile?.display_name, metadata?.full_name, metadata?.name]
    .find(name => typeof name === 'string' && name.trim())?.trim() || '';
}

export function nameInitials(name) {
  const words = name.trim().split(/\s+/u);
  const ends = words.length > 1 ? [words[0], words.at(-1)] : words;
  return ends.map(word => Array.from(word)[0]).join('').toUpperCase();
}

function warn(message) {
  let notice = document.getElementById('member-storage-alert');
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'member-storage-alert';
    notice.className = 'alert alert-warning position-fixed top-0 start-50 translate-middle-x';
    notice.style.zIndex = '2000';
    notice.setAttribute('role', 'alert');
    document.body.append(notice);
  }
  notice.textContent = message;
}

try {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  member = data.session?.user || null;
  if (!member && !document.body.classList.contains('bfl-page--account')) {
    blocked = true;
    location.replace(new URL('../../pages/account.html', import.meta.url));
  }
  isStudent = member?.app_metadata?.account_type === 'student';
  try {
    const cached = JSON.parse(sessionStorage.getItem(badgeKey));
    if (member && cached?.id === member.id && typeof cached.initials === 'string' && cached.initials) {
      showBadge(cached.initials);
    } else {
      sessionStorage.removeItem(badgeKey);
    }
  } catch { /* The live profile also works without browser storage. */ }
  supabase.auth.onAuthStateChange((_event, session) => {
    if ((session?.user.id || null) !== (member?.id || null)) {
      blocked = true;
      if (!signingInToPortal || !session) location.reload();
    }
  });
  if (member) {
    const [identity, assignments] = await Promise.all([
      supabase.from('profiles').select('display_name').eq('id', member.id).maybeSingle(),
      supabase.from('user_roles').select('role').eq('user_id', member.id),
      loadStudents()
    ]);
    profile = identity.data;
    const current = new URL(location.href);
    const selectionKey = 'bfl-active-student:' + member.id;
    let selected = current.searchParams.get('student');
    try { selected ??= sessionStorage.getItem(selectionKey); } catch {}
    enrollment = students.find(student => student.id === selected) || students[0] || null;
    if (enrollment) {
      try { sessionStorage.setItem(selectionKey, enrollment.id); } catch {}
      if (current.searchParams.has('student') && current.searchParams.get('student') !== enrollment.id) {
        location.replace(portalUrl(new URL('../../pages/account.html', import.meta.url)));
        blocked = true;
      }
      history.replaceState(history.state, '', portalUrl(current));
      const { data, error } = await supabase.from('member_records').select('section,value,version')
        .eq('user_id', enrollment.parent_id).eq('student_id', enrollment.id);
      if (error) throw error;
      for (const row of data) cache.set(row.section, row);
      if (cache.has('progress')) weeklyTotals = await loadWeeklyTotals([enrollment.id]);
    }
    if (!enrollment && !enrollmentError && !document.body.classList.contains('bfl-page--account')) {
      blocked = true;
      location.replace(new URL('../../pages/account.html#enrollment', import.meta.url));
    }
    for (const result of [identity, assignments]) if (result.error) throw result.error;
    roles = assignments.data.map(row => row.role);

  }
} catch {
  enrollmentError = true;
  blocked = true;
  warn('Member storage is unavailable. Reload before saving changes.');
}
export const program = enrollment?.program;
export const isParent = Boolean(member && !isStudent && !blocked);
const portalAllowed = !document.documentElement.hasAttribute('data-parent-portal-page') || isParent;
if (member && enrollment && !blocked && portalAllowed) document.documentElement.dataset.portalReady = '';
export const accountLabel = member ? (isStudent ? 'Student account' : 'Parent account') : '';
document.documentElement.dataset.program = program || (member ? 'Pending' : 'Demo');
export const memberInitials = nameInitials(memberName());
showBadge(memberInitials || (!member && !blocked ? 'JC' : ''));
if (member && !blocked) {
  try {
    sessionStorage.setItem(badgeKey, JSON.stringify({ id: member.id, initials: memberInitials }));
  } catch { /* Saving the display hint is optional. */ }
}
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

export function readJson(key, fallback = null) {
  if (blocked) return structuredClone(fallback);
  if (!member) return demo.readJson(key, fallback);
  const value = structuredClone(cache.get(sections[key])?.value ?? fallback);
  if (sections[key] === 'progress' && value?.goals) applyWeeklyTotals(value.goals, enrollment.id, weeklyTotals);
  return value;
}

function mergeProgressItem(state, part, value) {
  if (part !== 'goal') {
    state[part] = structuredClone(value);
    return;
  }
  const index = state.goals.findIndex(goal => goal.id === value.id);
  if (index < 0) state.goals.push(structuredClone(value));
  else state.goals[index] = structuredClone(value);
}

function goalDefinition(goal) {
  const {done, loggedToday, ...definition} = goal;
  return definition;
}

export async function saveProgressItem(state, part, value) {
  if (blocked) return false;
  if (!member) {
    const next = structuredClone(state);
    mergeProgressItem(next, part, value);
    if (!demo.writeJson('bfl-progress-goals-prototype-v1', next)) return false;
    mergeProgressItem(state, part, value);
    return true;
  }
  if (!enrollment) return false;
  const snapshot = cache.get('progress')?.value ?? structuredClone(emptyProgressState);
  const previous = part === 'goal' ? snapshot.goals.find(goal => goal.id === value.id) : snapshot[part];
  const submitted = part === 'goal' ? goalDefinition(value) : value;
  document.body.inert = true;
  try {
    const {error} = await supabase.rpc('save_progress_item', {
      p_student: enrollment.id, p_part: part,
      p_expected: part === 'goal' && previous ? goalDefinition(previous) : previous ?? null,
      p_value: submitted
    });
    if (error?.message === 'progress_item_changed') {
      warn('This item changed in another session. Refresh before editing it again.');
      return false;
    }
    if (error?.message === 'Goal limit reached') {
      warn('This student already has 15 goals. Refresh to see the latest list.');
      return false;
    }
    if (error) throw error;
    mergeProgressItem(snapshot, part, submitted);
    cache.set('progress', {value: snapshot});
    mergeProgressItem(state, part, submitted);
    if (part === 'goal') applyWeeklyTotals(state.goals, enrollment.id, weeklyTotals);
    return true;
  } catch {
    blocked = true;
    warn('Save could not be confirmed. Copy any unsaved text, then reload to see the latest changes.');
    return false;
  } finally { document.body.inert = false; }
}

export async function writeJson(key, value) {
  if (blocked) return false;
  if (!member) return demo.writeJson(key, value);
  if (!enrollment) return false;
  const section = sections[key];
  const previous = cache.get(section);
  const row = {user_id: enrollment.parent_id, student_id: enrollment.id, section, value: structuredClone(value), version: crypto.randomUUID()};
  if (section === 'progress') throw new Error('Use saveProgressItem for signed-in progress edits.');
  document.body.inert = true;
  try {
    const table = supabase.from('member_records');
    const request = previous
      ? table.update({value: row.value, version: row.version}).eq('user_id', row.user_id).eq('student_id', enrollment.id).eq('section', section).eq('version', previous.version)
      : table.insert(row);
    const { error } = await request.select('version').single();
    if (error) throw error;
    cache.set(section, row);
    return true;
  } catch {
    blocked = true;
    warn('Save could not be confirmed. Copy any unsaved text, then reload to see the latest changes.');
    return false;
  } finally {
    document.body.inert = false;
  }
}

function pathwayLesson(saved, pathway) {
  return saved?.byPathway ? saved.byPathway[pathway] : saved;
}

export async function familyPathwayProgress(children) {
  if (!member || isStudent || blocked) throw new Error('Family progress unavailable');
  const completed = new Map();
  const goals = new Map();
  for (let i = 0; i < children.length; i += 50) {
    const batch = children.slice(i, i + 50);
    const pathways = new Map(batch.map(child => [child.id, child.pathway]));
    const { data, error } = await supabase.from('member_records')
      .select('student_id,section,goals:value->goals,byPathway:value->byPathway,completed:value->completed')
      .eq('user_id', member.id).in('student_id', [...pathways.keys()]).in('section', ['lesson1', 'lesson2', 'progress']);
    if (error) throw error;
    const totals = await loadWeeklyTotals([...pathways.keys()]);
    for (const row of data) {
      if (row.section === 'progress') {
        applyWeeklyTotals(row.goals || [], row.student_id, totals);
        goals.set(row.student_id, row.goals || []);
      }
      else completed.set(row.student_id + ':' + row.section, Boolean(pathwayLesson(row, pathways.get(row.student_id))?.completed));
    }
  }
  return {completed, goals};
}

export function lesson(week) {
  if (member || blocked) {
    const saved = readJson('lesson' + week, {});
    const current = pathwayLesson(saved, enrollment?.pathway);
    return {reflection: '', completed: false, ...current};
  }
  return {
    reflection: demo.getStoredValue('bfl-playbook-demo-reflection-' + week, ''),
    completed: week === 1 || demo.getStoredValue('bfl-playbook-demo-completed-' + week) === 'yes'
  };
}

export async function saveLesson(week, reflection, completed) {
  if (blocked || (completed && !reflection.trim())) return false;
  if (member) {
    if (!enrollment?.pathway || enrollment.program === 'Training') return false;
    const key = 'lesson' + week;
    const saved = readJson(key, {});
    const success = await writeJson(key, {...saved, byPathway: {
      ...saved.byPathway, [enrollment.pathway]: {reflection, completed}
    }});
    if (success) document.dispatchEvent(new Event('bfl-progress-saved'));
    return success;
  }
  return demo.setStoredValue('bfl-playbook-demo-reflection-' + week, reflection)
    && (!completed || demo.setStoredValue('bfl-playbook-demo-completed-' + week, 'yes'));
}
