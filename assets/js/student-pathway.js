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

export function limitGoalCategories(select) {
  for (const option of [...select.options]) {
    if (!includesGoal(option.value)) option.remove();
  }
}
