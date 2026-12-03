import { bflCurriculumStages, bflMonthOneLessons } from '../curriculum-content.js';
import { studentPathway, showCurriculum, includesGoal, limitGoalCategories } from '../student-pathway.js';
import { member, program, lesson, saveLesson, readJson, writeJson, portalUrl } from '../member-store.js';
import { defaultProgressState, emptyProgressState } from '../progress-defaults.js';
import { escapeHtml } from '../common.js';
import { initializeNavigation } from '../navigation.js';

initializeNavigation('dashboard');

document.querySelector('[data-action="open-current"]').addEventListener('click', () => {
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
if (member) document.querySelector('.bfl-welcome').textContent = 'Welcome back. Here’s your progress this week.';

function renderGoals() {
  list.innerHTML = state.goals.map((goal, index) => {
    if (!includesGoal(goal.category)) return '';
    const done = Number(goal.done), target = Number(goal.target);
    return `<div class="bfl-goal-row"><input class="bfl-goal-check" id="dashboard-goal-${index}" data-index="${index}" type="checkbox" ${done >= target ? 'checked' : ''}>
      <div class="bfl-goal-info"><div class="bfl-goal-heading"><label class="bfl-goal-name" for="dashboard-goal-${index}">${escapeHtml(goal.name)}</label>
      <span class="bfl-goal-count">${done} / ${target} ${escapeHtml(goal.unit)}</span></div>
      <div class="bfl-goal-track" role="progressbar" aria-label="${escapeHtml(goal.name)}" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${target}">
      <div class="bfl-goal-fill" style="width:${Math.min(100,100*done/target)}%"></div></div></div></div>`;
  }).join('') || 'Your goals will appear here.';
  const visibleGoals = state.goals.filter(goal => includesGoal(goal.category));
  stats[1].textContent = visibleGoals.filter(goal => goal.done >= goal.target).length + ' / ' + visibleGoals.length;
}
list.addEventListener('change', async event => {
  const goal = state.goals[Number(event.target.dataset.index)];
  if (!goal) return;
  const before = goal.done;
  goal.done = event.target.checked ? goal.target : 0;
  if (!await writeJson(key, state)) goal.done = before;
  renderGoals();
});
limitGoalCategories(document.getElementById('bflNewGoalCategory'));
const newGoalForm = document.getElementById('bflAddGoalForm');
newGoalForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (!newGoalForm.reportValidity()) return;
  if (state.goals.length >= 15) { window.alert('You can track up to 15 goals.'); return; }
  const name = document.getElementById('bflNewGoalName').value.trim();
  if (!name) return;
  state.goals.push({id:crypto.randomUUID(), name, target:Number(document.getElementById('bflNewGoalTarget').value),
    unit:document.getElementById('bflNewGoalUnit').value, category:document.getElementById('bflNewGoalCategory').value,
    done:0, description:''});
  if (!await writeJson(key, state)) { state.goals.pop(); return; }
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
function refreshLessonCompletion() {
  const total = Number(lesson(1).completed) + Number(lesson(2).completed);
  stats[0].textContent = total + ' / 4';
  const donut = document.querySelector('.bfl-progress-donut');
  donut.setAttribute('aria-valuenow', total * 25);
  donut.style.background = `conic-gradient(#e9c852 ${total * 25}%, #ddd 0)`;
  donut.querySelector('strong').textContent = total * 25 + '%';
  document.querySelector('.bfl-progress-copy p').textContent = total + ' of 4 lessons complete';
  [...document.querySelectorAll('.bfl-week-dot')].slice(0,2).forEach((dot, i) => {
    const done = lesson(i+1).completed;
    dot.classList.toggle('done', done);
    dot.textContent = done ? '✓' : String(i+1);
  });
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
