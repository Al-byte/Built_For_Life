import { member, enrollment, enrollmentError, program } from './member-store.js';
export const studentPathway = enrollment?.pathway;
export const hasEnrollment = Boolean(enrollment);
export { enrollmentError };

export function showCurriculum() {
  const main = document.getElementById('mainContent');
  if (enrollmentError || (member && !studentPathway)) {
    const notice = document.createElement('p');
    notice.textContent = enrollmentError ? 'Unable to load your student’s pathway. Please refresh to try again.'
      : hasEnrollment ? 'The curriculum is available for students ages 6 through 17.'
      : 'Complete your student’s enrollment to see their curriculum. ';
    if (!hasEnrollment && !enrollmentError) {
      const link = document.createElement('a');
      link.href = new URL('../../pages/account.html#enrollment', import.meta.url);
      link.textContent = 'Enter student birthday';
      notice.append(link);
    }
    main.replaceChildren(notice);
  }
  main.hidden = false;
}

export function includesGoal(category) {
  if (program === 'Training') return category === 'Physical development';
  if (program === 'Mentoring') return category !== 'Physical development';
  return true;
}

const pillarExamples = {
  'Physical development': 'Walk briskly for 10 minutes',
  'Character': 'Listen without interrupting during a conversation',
  'Academic success': 'Read for 15 minutes',
  'Leadership': 'Invite a teammate to share an idea'
};

export function configureGoalForm(select, nameInput) {
  if (member) {
    const form = select.form;
    const unit = form.querySelector('select[id$="Unit"]');
    const target = form.querySelector('input[id$="Target"]');
    function updateWeeklyLimit() {
      target.max = unit.value === 'days' ? 7 : 20;
      target.labels[0].textContent = `Weekly target (1–${target.max})`;
    }
    unit.addEventListener('change', updateWeeklyLimit);
    select.closest('.modal').addEventListener('show.bs.modal', updateWeeklyLimit);
    updateWeeklyLimit();
  }
  for (const option of [...select.options]) {
    if (!includesGoal(option.value)) option.remove();
  }
  function showExample() {
    nameInput.placeholder = 'Example: ' + pillarExamples[select.value];
  }
  showExample();
  select.addEventListener('change', showExample);
  select.closest('.modal').addEventListener('show.bs.modal', showExample);
}
