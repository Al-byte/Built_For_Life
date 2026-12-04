import { supabase } from './supabase-client.js';
import { isStudent } from './member-store.js';

export function renderRing(donut, percent) {
  donut.setAttribute('aria-valuenow', percent);
  donut.style.background = `conic-gradient(#e9c852 ${percent}%, #ddd 0)`;
  donut.querySelector('strong').textContent = percent + '%';
}

export function addTrainingPilot(container, child) {
  const panel = document.createElement('section');
  panel.setAttribute('aria-label', 'Weekly training assignments');
  container.append(panel);

  async function load(message = '') {
    panel.textContent = 'Loading weekly training…';
    try {
      const { data, error } = await supabase.from('training_pilot_progress')
        .select('week,opens_on,available,title,activity,required_sessions,logged_sessions,session_notes')
        .eq('student_id', child.id).order('week');
      if (error || data.length !== 4) throw new Error();
      render(data, message);
    } catch {
      panel.textContent = 'Weekly training could not be loaded. ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'bfl-account-outline';
      retry.textContent = 'Try again';
      retry.onclick = () => load();
      panel.append(retry);
    }
  }

  function render(weeks, message) {
    const complete = week => week.available && week.logged_sessions >= week.required_sessions;
    const total = weeks.filter(complete).length;
    const progress = document.createElement('div');
    progress.className = 'bfl-pathway-progress';
    progress.innerHTML = '<div class="bfl-progress-donut" role="progressbar" aria-valuemin="0" aria-valuemax="100"><div class="bfl-progress-donut-inner"><strong></strong></div></div><div class="bfl-progress-copy"><strong>A little better, every week.</strong><p></p></div>';
    const ring = progress.querySelector('.bfl-progress-donut');
    ring.setAttribute('aria-label', 'Weekly training completion');
    renderRing(ring, total * 25);
    progress.querySelector('.bfl-progress-copy p').textContent = total + ' of 4 training weeks complete';
    const timeline = document.createElement('div');
    timeline.className = 'bfl-week-timeline';
    timeline.setAttribute('aria-label', 'Training week status');
    panel.replaceChildren(progress, timeline);
    const current = weeks.find(week => week.available && !complete(week));
    for (const [i, week] of weeks.entries()) {
      const done = complete(week);
      const step = document.createElement('div');
      step.className = 'bfl-timeline-step';
      step.innerHTML = '<span class="bfl-week-dot"></span><span class="bfl-timeline-label"></span>';
      timeline.append(step);
      const dot = step.querySelector('.bfl-week-dot');
      step.classList.toggle('current', week === current);
      dot.classList.toggle('current', week === current);
      dot.classList.toggle('done', done);
      if (done || week.available) dot.textContent = done ? '✓' : String(week.week);
      else dot.innerHTML = '<i aria-hidden="true" class="bi bi-lock"></i>';
      const state = done ? 'Complete' : week.available ? 'Open' : 'Locked';
      step.querySelector('.bfl-timeline-label').textContent = 'W' + week.week + ' · ' + ['Baseline', 'Practice', 'Control', 'Reflect'][i];
      if (!week.available) {
        step.title = 'Opens ' + week.opens_on + ' (UTC)';
        continue;
      }
      const details = document.createElement('section');
      details.className = 'mb-3';
      details.hidden = true;
      details.id = 'training-' + child.id + '-week-' + week.week;
      const title = document.createElement('h3');
      title.className = 'h5';
      title.textContent = week.title;
      details.append(title);
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'bfl-week-toggle';
      toggle.setAttribute('aria-label', 'Week ' + week.week + ': ' + week.title + ' (' + state + ')');
      toggle.setAttribute('aria-controls', details.id);
      toggle.setAttribute('aria-expanded', 'false');
      toggle.append(...step.childNodes);
      step.append(toggle);
      toggle.onclick = () => {
        details.hidden = !details.hidden;
        toggle.setAttribute('aria-expanded', String(!details.hidden));
      };
      function openLinkedWeek() {
        if (location.hash !== '#' + details.id) return;
        details.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        details.scrollIntoView();
      }
      const instruction = document.createElement('p');
      instruction.className = 'mt-2';
      instruction.textContent = week.activity;
      const count = document.createElement('p');
      const unit = week.required_sessions === 1 ? 'session' : 'sessions';
      count.textContent = `${week.logged_sessions} of ${week.required_sessions} ${unit} logged`;
      details.append(instruction, count);
      if (week.session_notes.length) {
        const notes = document.createElement('dl');
        for (const session of week.session_notes) {
          const label = document.createElement('dt');
          label.textContent = 'Session ' + session.session_number;
          const description = document.createElement('dd');
          description.textContent = session.activity_note;
          notes.append(label, description);
        }
        details.append(notes);
      }
      if (isStudent && !done) addLogForm(details, week);
      panel.append(details);
      openLinkedWeek();
    }
    if (message) {
      const receipt = document.createElement('p');
      receipt.setAttribute('role', 'status');
      receipt.textContent = message;
      panel.append(receipt);
    }
  }

  window.addEventListener('hashchange', () => {
    const details = document.getElementById(location.hash.slice(1));
    if (!details || !panel.contains(details)) return;
    if (details.hidden) panel.querySelector('[aria-controls="' + CSS.escape(details.id) + '"]')?.click();
    details.scrollIntoView();
  });

  function addLogForm(details, week) {
    const form = document.createElement('form');
    form.innerHTML = '<label class="d-block">What did you practice?<textarea class="form-control my-2" required maxlength="500"></textarea></label>' +
      '<button class="bfl-solid-button">Log session</button><p role="status" class="mt-2"></p>';
    const note = form.querySelector('textarea');
    const button = form.querySelector('button');
    const status = form.querySelector('[role="status"]');
    form.onsubmit = async event => {
      event.preventDefault();
      if (button.disabled) return;
      if (!note.value.trim()) {
        note.setCustomValidity('Describe your activity before saving.');
        note.reportValidity();
        return;
      }
      button.disabled = true;
      try {
        const { error } = await supabase.from('training_activity_logs').insert({
          student_id: child.id, week: week.week, session_number: week.logged_sessions + 1,
          activity_note: note.value.trim()
        });
        if (error && error.code !== '23505') throw error;
        await load(error ? 'This session was already recorded.' : 'Training session saved.');
        document.dispatchEvent(new Event('bfl-progress-saved'));
      } catch {
        status.textContent = 'Unable to confirm this session. Please try again.';
        button.disabled = false;
      }
    };
    note.oninput = () => note.setCustomValidity('');
    details.append(form);
  }
  load();
}
