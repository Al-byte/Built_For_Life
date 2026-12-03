import { supabase } from './supabase-client.js';
import { isStudent } from './member-store.js';
import { escapeHtml } from './common.js';

export function addTrainingPilot(container, child, template, renderRing) {
  const panel = document.createElement('section');
  panel.setAttribute('aria-label', 'Weekly training assignments');
  container.append(panel);

  async function load(message = '') {
    panel.textContent = 'Loading weekly training…';
    try {
      const { data, error } = await supabase.from('training_pilot_progress')
        .select('week,opens_on,available,title,activity,required_sessions,logged_sessions')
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
    const progress = template.querySelector('.bfl-pathway-progress').cloneNode(true);
    progress.removeAttribute('data-mentoring-only');
    const ring = progress.querySelector('.bfl-progress-donut');
    ring.setAttribute('aria-label', 'Weekly training completion');
    renderRing(ring, total * 25);
    progress.querySelector('.bfl-progress-copy strong').textContent = 'Weekly training';
    progress.querySelector('.bfl-progress-copy p').textContent = total + ' of 4 training weeks complete';
    const timeline = template.querySelector('.bfl-week-timeline').cloneNode(true);
    timeline.removeAttribute('data-mentoring-only');
    timeline.setAttribute('aria-label', 'Training week status');
    panel.replaceChildren(progress, timeline);
    const current = weeks.find(week => week.available && !complete(week));
    for (const [i, week] of weeks.entries()) {
      const done = complete(week);
      const step = timeline.children[i];
      const dot = step.querySelector('.bfl-week-dot');
      step.classList.toggle('current', week === current);
      dot.classList.toggle('current', week === current);
      dot.classList.toggle('done', done);
      dot.textContent = done ? '✓' : week.available ? String(week.week) : '🔒';
      const state = done ? 'Complete' : week.available ? 'Open' : 'Locked';
      step.querySelector('.bfl-timeline-label').textContent = 'W' + week.week + ' · ' + state;
      if (!week.available) {
        step.title = 'Opens ' + week.opens_on + ' (UTC)';
        continue;
      }
      const details = document.createElement('details');
      details.className = 'mb-3';
      details.open = week === current;
      details.innerHTML = '<summary>Week ' + week.week + ' · ' + escapeHtml(week.title) + '</summary>';
      const instruction = document.createElement('p');
      instruction.className = 'mt-2';
      instruction.textContent = week.activity;
      const count = document.createElement('p');
      count.textContent = week.logged_sessions + ' of ' + week.required_sessions + ' sessions logged';
      details.append(instruction, count);
      if (isStudent && !done) addLogForm(details, week);
      panel.append(details);
    }
    const next = weeks.find(week => !week.available);
    if (next) {
      const release = document.createElement('p');
      release.textContent = 'Week ' + next.week + ' opens ' + next.opens_on + ' (UTC).';
      panel.append(release);
    }
    if (message) {
      const receipt = document.createElement('p');
      receipt.setAttribute('role', 'status');
      receipt.textContent = message;
      panel.append(receipt);
    }
  }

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
