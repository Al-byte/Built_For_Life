import { bflCurriculumStages, bflMonthOneLessons } from '../curriculum-content.js';
import { studentPathway, showCurriculum } from '../student-pathway.js';
/**
 * BFL page module: weekly-playbook
 * Member and guest interactions.
 */
import { initializeNavigation } from '../navigation.js';
import { showToast } from '../common.js';
import { lesson, saveLesson, enrollment, program, portalUrl } from '../member-store.js';
import { addTrainingPilot } from '../training-pilot.js';

initializeNavigation('weekly-playbook');

// All interactions below are prototype-only. Authorization and locking must be enforced server-side in production.
  function initializeMentoringPlaybook() {
    'use strict';
    const lessons = {
      1: { week: 'Week 1 · Learn', title: 'Being gifted vs. being productive', description: 'Your gifts open the door. Your daily actions move you forward.', prompt: 'Identify one gift you have. How could you use it to complete one useful action this week?' },
      2: { week: 'Week 2 · Do', title: 'Put your gifts to work', description: 'Choose one strength. Turn it into a small, repeatable daily action.', prompt: 'Name one of your strengths, then write down a small daily action that uses that strength.' },
      3: { week: 'Week 3 · Account', title: 'Own your effort', unlock: 'Nov 2, 2026', days: 14 },
      4: { week: 'Week 4 · Reflect', title: 'Progress with a purpose', unlock: 'Nov 9, 2026', days: 21 }
    };
    if (studentPathway) {
      const stage = bflCurriculumStages[studentPathway];
      const label = stage.title + ' · Ages ' + studentPathway;
      document.querySelector('.bfl-playbook-pathway').textContent = label;
      document.querySelector('.bfl-dashboard-lesson-pathway').textContent = label;
      document.querySelector('.bfl-dashboard-lesson-next h4').textContent = stage.verb;
      bflMonthOneLessons[studentPathway].forEach((week, index) => {
        Object.assign(lessons[index + 1], week);
        const card = document.querySelector('[data-week="' + (index + 1) + '"]');
        card.querySelector('.bfl-playbook-title').textContent = week.title;
        card.querySelector('.bfl-playbook-description').textContent = week.description;
      });
    }
    const lessonModalEl = document.getElementById('bflLessonModal');
    const lessonModal = bootstrap.Modal.getOrCreateInstance(lessonModalEl);
    const lockedModalEl = document.getElementById('bflLockedLessonModal');
    const lockedModal = bootstrap.Modal.getOrCreateInstance(lockedModalEl);
    let unlockTrigger = null;
    let openingSchedule = false;
    let currentLesson = null;
    function notify(message) {
      showToast(document.getElementById('bflDemoToast'), {
        messageElement: document.getElementById('bflToastMessage'), message
      });
    }
    function refreshStatus() {
      for (const week of [1,2]) {
        const card = document.querySelector(`[data-week="${week}"]`);
        const step = document.querySelector(`[data-timeline="${week}"]`);
        const done = lesson(week).completed;
        card.dataset.state = done ? 'done' : 'ready';
        step.dataset.state = done ? 'done' : 'ready';
        step.querySelector('.bfl-playbook-timeline-dot').innerHTML = done ? '<i class="bi bi-check-lg" aria-hidden="true"></i>' : String(week);
        const badge = card.querySelector('.bfl-playbook-state');
        badge.innerHTML = done ? '<i class="bi bi-check-lg" aria-hidden="true"></i><span data-status-text>Completed</span>' : '<i class="bi bi-play-btn" aria-hidden="true"></i><span data-status-text>Ready for you</span>';
        const button = card.querySelector('[data-open-lesson]');
        button.innerHTML = (done ? 'Review lesson' : 'Open lesson') + ' <i class="bi bi-arrow-right" aria-hidden="true"></i>';
        if (done) step.removeAttribute('aria-current'); else step.setAttribute('aria-current','step');
      }
    }
    document.querySelectorAll('[data-open-lesson]').forEach(btn => btn.addEventListener('click', () => {
      const week = Number(btn.dataset.openLesson);
      currentLesson = week;
      const data = lessons[week];
      document.getElementById('bflLessonModalWeek').textContent = data.week + (week === 1 ? ' · 12 min' : ' · 10 min');
      document.getElementById('bflLessonModalTitle').textContent = data.title;
      document.getElementById('bflLessonModalDescription').textContent = data.description;
      document.getElementById('bflLessonSectionHeading').textContent = week === 1 ? 'The idea' : 'Your challenge';
      document.getElementById('bflLessonModalPrompt').textContent = week === 1
        ? 'Your gifts are a starting point. Talent, intelligence, and athletic ability become meaningful when you develop them through consistent action. Production means doing something purposeful with what you have.'
        : 'Choose one gift and put it to work. Keep the action small enough to repeat at home, at school, or with your team. Record your effort in your weekly goals.';
      if (studentPathway) {
        document.getElementById('bflLessonModalPrompt').textContent = data.description;
        document.getElementById('bflLessonModalDescription').textContent = bflCurriculumStages[studentPathway].description;
        document.querySelector('.bfl-dashboard-lesson-next p').textContent = 'Where could you try this activity today?';
      }
      document.getElementById('bflLessonReflection').value = lesson(week).reflection;
      document.getElementById('bflLessonSaveStatus').hidden = true;
      document.getElementById('bflMarkCompleted').innerHTML = (lesson(week).completed ? 'Save reflection' : 'Complete lesson') + ' <i class="bi bi-check-lg" aria-hidden="true"></i>';
      lessonModal.show();
    }));
    document.querySelectorAll('[data-unlock-details]').forEach(btn => btn.addEventListener('click', () => {
      const week = Number(btn.dataset.unlockDetails);
      const data = lessons[week];
      unlockTrigger = btn;
      document.getElementById('bflLockedLessonName').textContent = `Week ${week}: ${data.title}`;
      document.getElementById('bflLockedLessonDate').textContent = data.unlock;
      document.getElementById('bflLockedLessonDays').textContent = String(data.days);
      lockedModal.show();
    }));
    lockedModalEl.addEventListener('hidden.bs.modal', () => {
      if (!openingSchedule) unlockTrigger?.focus();
    });
    document.getElementById('bflPreviewUnlockSchedule').addEventListener('click', () => {
      openingSchedule = true;
      lockedModalEl.addEventListener('hidden.bs.modal', () => {
        const scheduleEl = document.getElementById('bflUnlockModal');
        scheduleEl.addEventListener('hidden.bs.modal', () => unlockTrigger?.focus(), { once: true });
        bootstrap.Modal.getOrCreateInstance(scheduleEl).show();
        openingSchedule = false;
      }, { once: true });
      lockedModal.hide();
    });
    document.getElementById('bflMarkCompleted').addEventListener('click', async () => {
      if (currentLesson == null) return;
      const reflection = document.getElementById('bflLessonReflection');
      const status = document.getElementById('bflLessonSaveStatus');
      if (!reflection.value.trim()) {
        status.textContent = 'Enter a reflection before saving.';
        status.hidden = false;
        reflection.focus();
        return;
      }
      const saved = await saveLesson(currentLesson, reflection.value, true);
      status.hidden = false;
      if (!saved) { status.textContent = 'Unable to save this lesson.'; return; }
      refreshStatus();
      document.getElementById('bflMarkCompleted').innerHTML = 'Save reflection <i class="bi bi-check-lg" aria-hidden="true"></i>';
      lessonModal.hide();

    });
    lessonModalEl.addEventListener('shown.bs.modal', () => {
      lessonModalEl.querySelector('.modal-content').scrollTop = 0;
    });
    refreshStatus();
  }

const main = document.getElementById('mainContent');
if (program === 'Training') {
  const heading = main.querySelector('h1');
  main.replaceChildren(heading);
} else {
  initializeMentoringPlaybook();
}
if (studentPathway && (program === 'Training' || program === 'Both')) {
  const training = document.createElement('section');
  training.className = 'bfl-panel p-4 my-3';
  const title = document.createElement('h2');
  title.textContent = 'Training · Ages ' + studentPathway;
  training.append(title);
  main.append(training);
  if (studentPathway === '15–17') addTrainingPilot(training, enrollment);
  else {
    const note = document.createElement('p');
    note.textContent = 'Weekly training assignments are not yet available for this age group.';
    const link = document.createElement('a');
    link.href = portalUrl('curriculum.html');
    link.textContent = 'Open training curriculum';
    training.append(note, link);
  }
}

showCurriculum();
