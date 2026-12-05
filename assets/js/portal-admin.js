import { supabase } from './supabase-client.js';

export function initializePortalAdmin() {
  document.getElementById('staffTools').hidden = false;
  initializeEnrollmentCorrection();
  const refreshMessages = initializeCoachMessageEditor();
  const publisher = document.getElementById('coachPublisher');
  const receipt = publisher.querySelector('[role=status]');
  let submission;
  publisher.addEventListener('submit', async event => {
    event.preventDefault();
    const fields = new FormData(publisher);
    const message = {kind:fields.get('kind'), title:fields.get('title').trim(), body:fields.get('body').trim()};
    if (!message.title || !message.body) {
      receipt.textContent = 'Enter a title and a message.';
      return;
    }
    const signature = JSON.stringify(message);
    if (submission?.signature !== signature) submission = {signature,id:crypto.randomUUID()};
    const button = publisher.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const {error} = await supabase.from('coach_publications').insert({id:submission.id,...message});
      if (error && error.code !== '23505') throw error;
      submission = null;
      publisher.reset();
      receipt.textContent = 'Coach message published.';
      refreshMessages();
    } catch {
      receipt.textContent = 'Publication could not be confirmed. Try again.';
    } finally { button.disabled = false; }
  });

  const inbox = document.getElementById('feedbackInbox');
  const filter = inbox.querySelector('select');
  const list = inbox.querySelector('[data-feedback-list]');
  const status = inbox.querySelector('[role=status]');
  const more = inbox.querySelector('[data-load-feedback]');
  let generation = 0;
  let cursor;
  async function load(reset) {
    if (reset) {
      generation++;
      cursor = null;
      list.replaceChildren();
    }
    const request = generation;
    const reviewed = filter.value === 'true';
    more.disabled = true;
    status.textContent = 'Loading feedback…';
    let query = supabase.from('member_feedback')
      .select('id,created_at,submitter_role,category,message,submitted_by,student_id')
      .eq('reviewed',reviewed).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(21);
    if (cursor) query = query.or('created_at.lt.' + cursor.created_at +
      ',and(created_at.eq.' + cursor.created_at + ',id.lt.' + cursor.id + ')');
    const {data,error} = await query;
    if (request !== generation) return;
    more.disabled = false;
    if (error) {
      status.textContent = 'Feedback could not be loaded.';
      more.hidden = false;
      more.textContent = 'Try again';
      return;
    }
    more.textContent = 'Load more';
    more.hidden = data.length <= 20;
    for (const item of data.slice(0,20)) {
      cursor = item;
      const article = document.createElement('article');
      article.className = 'border-bottom py-3';
      const title = document.createElement('h3');
      title.className = 'h5';
      title.textContent = item.category;
      const meta = document.createElement('p');
      meta.textContent = (item.submitter_role || 'Unknown sender') + ' · ' + new Date(item.created_at).toLocaleString();
      const message = document.createElement('p');
      message.textContent = item.message;
      const source = document.createElement('details');
      const label = document.createElement('summary');
      label.textContent = 'Submission details';
      source.append(label, 'Account: ' + (item.submitted_by || 'Unknown') + ' · Student portal: ' + (item.student_id || 'Unknown'));
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'bfl-account-outline mt-2';
      button.textContent = reviewed ? 'Reopen' : 'Mark reviewed';
      button.onclick = async () => {
        button.disabled = true;
        const result = await supabase.from('member_feedback').update({reviewed:!reviewed}).eq('id',item.id).select('id').single();
        if (request !== generation) return;
        if (result.error) {
          status.textContent = 'Review status could not be saved. Try again.';
          button.disabled = false;
        } else await load(true);
      };
      article.append(title,meta,message,source,button);
      list.append(article);
    }
    status.textContent = list.childElementCount ? '' : 'No feedback in this view.';
  }
  inbox.addEventListener('toggle', () => { if (inbox.open) load(true); });
  filter.onchange = () => load(true);
  more.onclick = () => load(false);
}

function initializeCoachMessageEditor() {
  const panel = document.getElementById('coachMessages');
  const form = panel.querySelector('form');
  const select = form.elements.publication;
  const status = panel.querySelector('[role=status]');
  const more = panel.querySelector('[data-more]');
  const kinds = {note:'Dashboard note', announcements:'Announcement', 'weekly-challenge':'Weekly challenge'};
  let rows = [], request = 0;
  function showSelection() {
    const row = rows[select.selectedIndex];
    form.elements.title.value = row.title;
    form.elements.body.value = row.body;
  }
  async function load(reset, notice = '') {
    const version = ++request;
    if (reset) { rows = []; select.replaceChildren(); form.hidden = true; }
    more.disabled = true;
    let query = supabase.from('coach_publications').select('id,kind,title,body,revision,published_at')
      .eq('withdrawn',false).order('published_at',{ascending:false}).order('id',{ascending:false}).limit(21);
    const last = rows.at(-1);
    if (last) query = query.or('published_at.lt.' + last.published_at +
      ',and(published_at.eq.' + last.published_at + ',id.lt.' + last.id + ')');
    const {data,error} = await query;
    if (version !== request) return;
    more.disabled = false;
    if (error) { more.hidden = false; status.textContent = 'Messages could not be loaded. Try again.'; return; }
    for (const row of data.slice(0,20)) {
      rows.push(row);
      select.add(new Option(kinds[row.kind] + ' · ' + row.title,row.id));
    }
    more.hidden = data.length <= 20;
    form.hidden = !rows.length;
    if (!last && rows.length) showSelection();
    status.textContent = notice || (rows.length ? '' : 'No published messages.');
  }
  async function save(withdraw) {
    const row = rows[select.selectedIndex];
    if (!row) return;
    if (withdraw) {
      const detail = row.kind === 'note' ? '' : ' This also removes its Huddle thread and replies.';
      if (!confirm('Withdraw “' + row.title + '” from student portals?' + detail)) return;
    }
    const title = form.elements.title.value.trim(), body = form.elements.body.value.trim();
    if (!withdraw && (!title || !body)) { status.textContent = 'Enter a title and message.'; return; }
    const controls = [...form.elements,more];
    controls.forEach(control => control.disabled = true);
    try {
      const {error} = await supabase.rpc('revise_coach_message',{
        p_id:row.id,p_revision:row.revision,p_title:title,p_body:body,p_withdraw:withdraw
      });
      if (error) { status.textContent = error.message; return; }
      await load(true,withdraw ? 'Message withdrawn.' : 'Message updated.');
    } finally { controls.forEach(control => control.disabled = false); }
  }
  panel.ontoggle = () => { if (panel.open) load(true); };
  more.onclick = () => load(false);
  select.onchange = showSelection;
  form.onsubmit = event => { event.preventDefault(); save(false); };
  panel.querySelector('[data-withdraw]').onclick = () => save(true);
  return () => { if (panel.open) load(true); };
}

function initializeEnrollmentCorrection() {
  const lookup = document.getElementById('familyLookup');
  const form = document.getElementById('enrollmentCorrection');
  const status = document.getElementById('correctionStatus');
  const {student,birthday,program} = form.elements;
  let children = [];
  let search = 0;
  function showStudent() {
    const child = children[student.selectedIndex];
    birthday.value = child.birth_date;
    program.value = child.program;
  }
  lookup.oninput = () => { search++; form.hidden = true; status.textContent = ''; };
  lookup.onsubmit = async event => {
    event.preventDefault();
    const version = ++search;
    form.hidden = true;
    status.textContent = 'Finding family…';
    const {data,error} = await supabase.rpc('find_enrollments',{p_email:lookup.elements.email.value.trim()});
    if (version !== search) return;
    if (error || !data.length) {
      status.textContent = error ? 'Family lookup failed. Try again.' : 'No enrolled students found for this email.';
      return;
    }
    children = data;
    student.replaceChildren(...children.map(child => new Option(child.student_name,child.id)));
    showStudent();
    form.hidden = false;
    status.textContent = '';
  };
  student.onchange = () => { showStudent(); status.textContent = ''; };
  form.onsubmit = async event => {
    event.preventDefault();
    const child = children[student.selectedIndex];
    const birth = birthday.value, path = program.value;
    const controls = [...form.elements,...lookup.elements];
    controls.forEach(control => control.disabled = true);
    try {
      const {error} = await supabase.rpc('correct_enrollment',{
        p_student:child.id,p_birth:birth,p_program:path,p_old_birth:child.birth_date,p_old_program:child.program
      });
      if (error) { status.textContent = error.message; return; }
      child.birth_date = birth;
      child.program = path;
      status.textContent = 'Enrollment updated. Reopen the student portal to see the corrected pathway.';
    } finally { controls.forEach(control => control.disabled = false); }
  };
}
