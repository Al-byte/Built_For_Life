import { bflCurriculumStages, bflMonthOneLessons } from '../curriculum-content.js';
import { studentPathway, showCurriculum, includesGoal, configureGoalForm } from '../student-pathway.js';
import { member, memberName, program, lesson, saveLesson, readJson, writeJson, saveProgressItem, portalUrl, enrollment, students, isStudent, familyPathwayProgress, logGoalProgress, watchGoalCalendar } from '../member-store.js';
import { defaultProgressState, emptyProgressState } from '../progress-defaults.js';
import { escapeHtml } from '../common.js';
import { initializeNavigation } from '../navigation.js';
import { addTrainingPilot, renderRing } from '../training-pilot.js';

initializeNavigation('dashboard');
if (member) {
  import('../supabase-client.js').then(async ({supabase}) => {
    const {data} = await supabase.from('current_coach_publications')
      .select('title,body').eq('kind','note').maybeSingle();
    const card = document.querySelector('.bfl-coach-card');
    if (data && card) {
      card.removeAttribute('data-mentoring-only');
      card.hidden = false;
      card.querySelector('h2').textContent = data.title;
      card.querySelector('blockquote').textContent = data.body;
      card.querySelector('.bfl-coach-name').textContent = 'Built For Life coaching team';
      card.querySelector('.bfl-coach-role').textContent = '';
    }
  });
}

document.querySelector('[data-action="open-current"]').addEventListener('click', () => {
  if (member) {
    document.getElementById('student-next-steps')?.scrollIntoView();
    return;
  }
  window.location.href = portalUrl(program === 'Training' ? 'pages/curriculum.html' : 'pages/weekly-playbook.html');
});

const key = 'bfl-progress-goals-prototype-v1';
const state = readJson(key, structuredClone(member ? emptyProgressState : defaultProgressState));
const list = document.getElementById('bflGoalsList');
const stats = document.querySelectorAll('.bfl-stat-value');
const pathway = studentPathway || readJson('bfl-account-demo-v1', {}).pathway || '6–8';
document.querySelector('.bfl-pathway-subtitle').textContent = 'Ages ' + pathway;
document.getElementById('pathwayHeading').textContent = bflCurriculumStages[pathway]?.title;
stats[3].textContent = pathway;
stats[2].textContent = state.checkin.savedAt ? '1 logged' : '0 logged';
if (member && enrollment) {
  import('../supabase-client.js').then(async ({supabase}) => {
    const {count,error} = await supabase.from('daily_checkins').select('student_id',{count:'exact',head:true}).eq('student_id',enrollment.id);
    stats[2].textContent = error ? 'Unavailable' : count + ' logged';
  });
}
if (member) {
  const firstName = memberName().trim().split(/\s+/u)[0];
  let progress = 'your progress';
  if (!isStudent && students.length === 1) progress = 'your child’s progress';
  if (!isStudent && students.length > 1) progress = 'your children’s progress';
  const welcome = firstName ? `Welcome back, ${firstName}!` : 'Welcome back.';
  document.querySelector('.bfl-welcome').textContent = `${welcome} Here’s ${progress} for this week.`;
}

function renderGoals() {
  const training = document.getElementById('active-training-goals');
  if (training) renderTrainingGoals(training, state.goals);
  list.innerHTML = state.goals.map((goal, index) => {
    if (!includesGoal(goal.category)) return '';
    const done = Number(goal.done), target = Number(goal.target);
    const dailyLogged = goal.unit === 'days' && goal.loggedToday;
    const control = member
      ? `<button type="button" id="dashboard-goal-${index}" data-index="${index}" aria-label="Log progress for ${escapeHtml(goal.name)}" class="btn btn-outline-secondary btn-sm" ${done >= target || dailyLogged ? 'disabled' : ''}>${done >= target ? '✓' : dailyLogged ? 'Logged today' : '+1'}</button>`
      : `<input class="bfl-goal-check" id="dashboard-goal-${index}" data-index="${index}" type="checkbox" ${done >= target ? 'checked' : ''}>`;
    return `<div class="bfl-goal-row">${control}
      <div class="bfl-goal-info"><div class="bfl-goal-heading"><label class="bfl-goal-name" for="dashboard-goal-${index}">${escapeHtml(goal.name)}</label>
      <span class="bfl-goal-count">${done} / ${target} ${escapeHtml(goal.unit)}</span></div>
      <div class="bfl-goal-track" role="progressbar" aria-label="${escapeHtml(goal.name)}" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${target}">
      <div class="bfl-goal-fill" style="width:${Math.min(100,100*done/target)}%"></div></div></div></div>`;
  }).join('') || 'Your goals will appear here.';
  const visibleGoals = state.goals.filter(goal => includesGoal(goal.category));
  stats[1].textContent = visibleGoals.filter(goal => goal.done >= goal.target).length + ' / ' + visibleGoals.length;
}
list.addEventListener('click', async event => {
  const button = event.target.closest('button[data-index]');
  if (!button || button.disabled) return;
  button.disabled = true;
  await logGoalProgress(state.goals[Number(button.dataset.index)]);
  renderGoals();
});
list.addEventListener('change', async event => {
  const goal = state.goals[Number(event.target.dataset.index)];
  if (!goal) return;
  const before = goal.done;
  goal.done = event.target.checked ? goal.target : 0;
  if (!await writeJson(key, state)) goal.done = before;
  renderGoals();
});
configureGoalForm(document.getElementById('bflNewGoalCategory'), document.getElementById('bflNewGoalName'));
const newGoalForm = document.getElementById('bflAddGoalForm');
newGoalForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!newGoalForm.reportValidity()) return;
  if (state.goals.length >= 15) { window.alert('You can track up to 15 goals.'); return; }
  const name = document.getElementById('bflNewGoalName').value.trim();
  if (!name) return;
  const goal = {id:crypto.randomUUID(), name, target:Number(document.getElementById('bflNewGoalTarget').value),
    unit:document.getElementById('bflNewGoalUnit').value, category:document.getElementById('bflNewGoalCategory').value,
    done:0, description:''};
  if (!await saveProgressItem(state, 'goal', goal)) return;
  renderGoals();
  newGoalForm.reset();
  bootstrap.Modal.getOrCreateInstance(document.getElementById('bflAddGoalModal')).hide();
});
renderGoals();

// Both dashboard buttons use this single Bootstrap dialog.
const lessonDialog = document.getElementById('bflDashboardLessonModal');
const reflection = document.getElementById('bflDashboardReflection');
const completeLesson = document.getElementById('bflDashboardCompleteLesson');
const lessonStatus = document.getElementById('bflDashboardLessonStatus');
const activeCard = document.querySelector('.bfl-pathway-card');
const cardTemplate = activeCard.cloneNode(true);
function renderCompletion(card, weeks) {
  const total = weeks.filter(Boolean).length;
  renderRing(card.querySelector('.bfl-progress-donut'), total * 25);
  card.querySelector('.bfl-progress-copy p').textContent = total + ' of 4 lessons complete';
  [...card.querySelectorAll('.bfl-week-dot')].slice(0,2).forEach((dot, i) => {
    const done = weeks[i];
    dot.classList.toggle('done', done);
    dot.textContent = done ? '✓' : String(i+1);
  });
}
function refreshLessonCompletion() {
  const weeks = [lesson(1).completed, lesson(2).completed];
  stats[0].textContent = weeks.filter(Boolean).length + ' / 4';
  renderCompletion(activeCard, weeks);
  completeLesson.textContent = lesson(2).completed ? 'Save reflection' : 'Complete lesson';
}
lessonDialog.addEventListener('show.bs.modal', () => {
  reflection.value = lesson(2).reflection;
  lessonStatus.hidden = true;
  refreshLessonCompletion();
});
completeLesson.addEventListener('click', async () => {
  if (!reflection.value.trim()) {
    lessonStatus.textContent = 'Enter a reflection before saving.';
    lessonStatus.hidden = false;
    reflection.focus();
    return;
  }
  const saved = await saveLesson(2, reflection.value, true);
  refreshLessonCompletion();
  if (saved) {
    bootstrap.Modal.getOrCreateInstance(lessonDialog).hide();
  } else {
    lessonStatus.textContent = 'Unable to save your lesson.';
    lessonStatus.hidden = false;
  }
});
refreshLessonCompletion();

lessonDialog.addEventListener('hide.bs.modal', async () => {
  const previous = lesson(2);
  if (reflection.value !== previous.reflection) {
    await saveLesson(2, reflection.value, previous.completed);
  }
});

if (studentPathway) {
  const stage = bflCurriculumStages[studentPathway];
  const weeks = bflMonthOneLessons[studentPathway];
  const current = weeks[1];
  for (const node of document.querySelectorAll('.bfl-lesson-title, #bflDashboardLessonTitle')) node.textContent = current.title;
  document.querySelector('.bfl-lesson-description').textContent = current.description;
  document.querySelector('.bfl-dashboard-lesson-body > p').textContent = stage.description;
  document.querySelector('.bfl-dashboard-lesson-body > h3 + p').textContent = current.description;
  document.querySelector('.bfl-dashboard-lesson-pathway').textContent = stage.title + ' · Ages ' + studentPathway;
  document.querySelector('.bfl-dashboard-lesson-next h4').textContent = stage.verb;
  document.querySelector('.bfl-dashboard-lesson-next p').textContent = 'Where could you try this activity today?';
  document.querySelector('.bfl-lesson-art').hidden = true;
  for (const note of document.querySelectorAll('.bfl-event-note')) {
    if (note.textContent.startsWith('Next playbook unlock')) note.previousElementSibling.textContent = 'Week 3: ' + weeks[2].title;
  }
  stats[3].nextElementSibling.textContent = stage.verb;
}
if (program === 'Training') {
  document.querySelector('[data-action="open-current"]').textContent = 'Open training curriculum';
  document.querySelector('.bfl-lesson-card').closest('section').hidden = true;
  for (const area of document.querySelectorAll('.bfl-pathway-area')) area.hidden = area.textContent.trim() !== 'Physical development';
}
if (program === 'Mentoring') {
  for (const area of document.querySelectorAll('.bfl-pathway-area')) area.hidden = area.textContent.trim() === 'Physical development';
}
showCurriculum();
if (member) document.querySelector('[data-action="open-current"]')?.replaceChildren('View your next step');

function renderTrainingGoals(summary, goals) {
  const physical = goals.filter(goal => goal.category === 'Physical development');
  summary.textContent = physical.length ? '' : 'No training goals recorded yet.';
  for (const goal of physical) {
    const row = cardTemplate.querySelector('.bfl-pathway-progress').cloneNode(true);
    row.removeAttribute('data-mentoring-only');
    const ring = row.querySelector('.bfl-progress-donut');
    ring.setAttribute('aria-label', goal.name + ' completion');
    const percent = goal.target > 0 ? Math.round(100 * goal.done / goal.target) : 0;
    renderRing(ring, Math.max(0, Math.min(100, percent)));
    row.querySelector('.bfl-progress-copy strong').textContent = goal.name;
    row.querySelector('.bfl-progress-copy p').textContent = goal.done + ' of ' + goal.target + ' ' + goal.unit;
    summary.append(row);
  }
}

function addTrainingProgress(card, child, selected) {
  const pilot = child.pathway === '15–17';
  if (pilot) {
    const container = document.createElement('div');
    card.querySelector('.bfl-pathway-areas').before(container);
    addTrainingPilot(container, child);
    const physical = [...card.querySelectorAll('.bfl-pathway-area')].find(area => area.textContent.trim() === 'Physical development');
    const goalsLink = document.createElement('a');
    goalsLink.href = portalUrl('pages/progress-goals.html', child.id);
    goalsLink.className = 'text-reset text-decoration-none';
    goalsLink.setAttribute('aria-label', 'View physical development goals for ' + child.student_name);
    goalsLink.append(...physical.childNodes);
    physical.append(goalsLink);
    return;
  }
  const heading = document.createElement('h3');
  heading.className = 'h5 mt-4';
  heading.textContent = 'Training progress';
  const training = document.createElement('div');
  const link = document.createElement('a');
  link.className = 'bfl-section-link mt-3';
  link.href = portalUrl('pages/progress-goals.html', child.id);
  link.textContent = 'View training goals';
  card.querySelector('.bfl-pathway-areas').before(heading, training, link);
  if (selected) {
    training.id = 'active-training-goals';
    renderTrainingGoals(training, state.goals);
  } else training.textContent = 'Loading training goals…';
  return training;
}

if (isStudent && studentPathway && program !== 'Mentoring') addTrainingProgress(activeCard, enrollment, true);

const calendarGoals = new Map();
const siblingTraining = new Map();
if (enrollment) calendarGoals.set(enrollment.id, () => state.goals);
if (member && !isStudent && enrollment) {
  const siblingCards = [];
  const fragment = document.createDocumentFragment();
  for (const child of students) {
    const selected = child.id === enrollment.id;
    const card = selected ? activeCard : cardTemplate.cloneNode(true);
    const title = card.querySelector('.bfl-pathway-title');
    title.id = 'pathway-' + child.id;
    card.setAttribute('aria-labelledby', title.id);
    card.querySelector('.bfl-card-eyebrow').textContent = 'Development pathway';
    title.textContent = child.student_name;
    const stage = bflCurriculumStages[child.pathway];
    card.querySelector('.bfl-pathway-subtitle').textContent = stage
      ? stage.title + ' · Ages ' + child.pathway + ' · ' + child.program
      : 'Outside program age range · ' + child.program;
    for (const area of card.querySelectorAll('.bfl-pathway-area')) {
      const physical = area.textContent.trim() === 'Physical development';
      area.hidden = !stage || (physical ? child.program === 'Mentoring' : child.program === 'Training');
    }
    for (const section of card.querySelectorAll('[data-mentoring-only]')) {
      section.removeAttribute('data-mentoring-only');
      section.hidden = !stage || child.program === 'Training' || !selected;
    }
    let training;
    if (stage && child.program !== 'Mentoring') {
      training = addTrainingProgress(card, child, selected);
    }
    if (!selected && stage) siblingCards.push({child, card, training});
    fragment.append(card);
  }
  if (studentPathway) document.querySelector('.bfl-horizon-card').before(fragment);
  else document.getElementById('mainContent').append(fragment);
  try {
    const {completed, goals} = await familyPathwayProgress(siblingCards.map(entry => entry.child));
    for (const {child, card, training} of siblingCards) {
      if (training) {
        const childGoals = goals.get(child.id) || [];
        renderTrainingGoals(training, childGoals);
        calendarGoals.set(child.id, () => childGoals);
        siblingTraining.set(training, childGoals);
      }
      if (child.program === 'Training') continue;
      renderCompletion(card, [1, 2].map(week => completed.get(child.id + ':lesson' + week)));
      card.querySelector('.bfl-pathway-progress').hidden = false;
      card.querySelector('.bfl-week-timeline').hidden = false;
    }
  } catch {
    for (const {card, training} of siblingCards) {
      if (training) training.replaceChildren();
      const notice = document.createElement('p');
      notice.textContent = 'Progress could not be loaded. Refresh to try again.';
      card.append(notice);
    }
  }
}
watchGoalCalendar(calendarGoals, () => {
  renderGoals();
  for (const [panel, goals] of siblingTraining) renderTrainingGoals(panel, goals);
});
