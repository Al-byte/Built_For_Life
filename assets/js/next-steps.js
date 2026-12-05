import { accountLabel, enrollment, enrollmentError, isStudent, lesson, portalUrl } from './member-store.js';
import { supabase } from './supabase-client.js';
import { bflMonthOneLessons } from './curriculum-content.js';

async function nextSteps() {
  const link = path => portalUrl(new URL('../../' + path, import.meta.url));
  if (enrollmentError) return [{title: 'Progress is unavailable. Refresh to try again.'}];
  if (!enrollment) return [{title: isStudent ? 'Your student portal is unavailable.' : 'Enroll a student to get started.', href: link('pages/account.html#enrollment'), action: 'My account'}];
  if (!enrollment.pathway) return [{title: 'This enrollment is outside the program age range.'}];
  const steps = [];
  if (enrollment.program !== 'Training') {
    const week = [1, 2].find(n => !lesson(n).completed);
    steps.push(week ? {
      title: 'Mentoring · Week ' + week + ' · ' + bflMonthOneLessons[enrollment.pathway][week - 1].title,
      href: link('pages/weekly-playbook.html#lesson-week-' + week), action: 'Open lesson', ready: true
    } : {title: 'You’re caught up on available mentoring lessons.'});
  }
  if (enrollment.program === 'Mentoring') return steps;
  if (enrollment.pathway !== '15–17') {
    steps.push({title: 'Your training curriculum', href: link('pages/curriculum.html'), action: 'View curriculum'});
    return steps;
  }
  const {data, error} = await supabase.from('training_pilot_progress')
    .select('week,title,available,opens_on,required_sessions,logged_sessions')
    .eq('student_id', enrollment.id).order('week');
  if (error || data?.length !== 4) return [...steps, {title: 'Training progress is unavailable. Refresh to try again.'}];
  const open = data.find(w => w.available && w.logged_sessions < w.required_sessions);
  const upcoming = data.find(w => !w.available);
  steps.push(open ? {
    title: 'Training · Week ' + open.week + ' · ' + open.title,
    href: link('dashboard.html#training-' + enrollment.id + '-week-' + open.week), action: 'Open assignment', ready: true
  } : {title: 'You’re caught up on available training assignments.'});
  if (upcoming) steps.push({title: 'Training week ' + upcoming.week + ' opens ' + upcoming.opens_on + ' (UTC).'});
  return steps;
}

export function connectNextSteps(modal, page) {
  if (!accountLabel) return;
  const list = modal.querySelector('.bfl-notifications-list');
  modal.querySelector('.bfl-notifications-eyebrow').textContent = 'Notifications';
  modal.querySelector('.bfl-notifications-playbook').remove();
  list.textContent = 'Loading progress…';
  const dots = document.querySelectorAll('.bfl-notice-dot');
  let dashboardList;
  if (page === 'dashboard') {
    const old = document.getElementById('nextStepHeading').closest('section');
    old.hidden = true;
    const section = document.createElement('section');
    section.id = 'student-next-steps';
    section.className = 'bfl-panel p-4';
    section.innerHTML = '<h2>Your next step</h2><ul class="list-unstyled mb-0"></ul>';
    old.before(section);
    dashboardList = section.querySelector('ul');
    dashboardList.textContent = 'Loading progress…';
    document.querySelector('.bfl-horizon-card').hidden = true;
    document.querySelector('.bfl-date').lastChild.textContent = ' ' + new Intl.DateTimeFormat(undefined, {weekday:'long', month:'long', day:'numeric'}).format(new Date());
  }
  let request = 0;
  async function refresh() {
    const version = ++request;
    const steps = await nextSteps().catch(() => [{title:'Progress is unavailable. Refresh to try again.'}]);
    if (version !== request) return;
    for (const dot of dots) dot.hidden = !steps.some(s => s.ready);
    for (const target of [list, dashboardList].filter(Boolean)) {
      target.replaceChildren();
      for (const step of steps) {
        const item = document.createElement('li');
        item.className = 'py-2';
        item.textContent = step.title;
        if (step.href) {
          const anchor = document.createElement('a');
          anchor.className = 'bfl-section-link d-block';
          anchor.href = step.href;
          anchor.textContent = step.action;
          item.append(anchor);
        }
        target.append(item);
      }
    }
  }
  list.addEventListener('click', event => {
    if (event.target.closest('a')) window.bootstrap?.Modal.getInstance(modal)?.hide();
  });
  modal.addEventListener('show.bs.modal', refresh);
  document.addEventListener('bfl-progress-saved', refresh);
  refresh();
}
