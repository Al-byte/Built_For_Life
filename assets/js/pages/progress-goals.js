import { includesGoal, configureGoalForm } from '../student-pathway.js';
/**
 * BFL page module: progress-goals
 * Member and guest interactions.
 */
import { emptyProgressState, defaultProgressState as defaults } from '../progress-defaults.js';
import { supabase } from '../supabase-client.js';
import { initializeNavigation } from '../navigation.js';
import { byId as el, escapeHtml, cloneData as clone, clampNumber as number, showToast } from '../common.js';
import { readJson, writeJson, saveProgressItem, member, enrollment, logGoalProgress, watchGoalCalendar } from '../member-store.js';

initializeNavigation('progress-goals');
if (member) {
  el('bflProgressStorageNotice').textContent = 'Progress is saved to this student’s account. Goal weeks run Monday through Sunday, Eastern time.';
}

(() => {
  'use strict';
  const KEY = 'bfl-progress-goals-prototype-v1';


let state = clone(member ? emptyProgressState : defaults);
  try {
    const stored = readJson(KEY);
    if(stored && Array.isArray(stored.goals) && stored.grades && stored.checkin){
      state = {goals:stored.goals.slice(0,15), grades:stored.grades,checkin:stored.checkin};
    }
  } catch(e) { /* Browsers may block storage; the page still works in memory. */ }

const persist = () => writeJson(KEY, state);
  const historyPanel = el('checkinHistory');
  const easternDate = new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',dateStyle:'short'});
  const moodLabels = {'on-track':'On track',working:'Working on it',support:'Need support'};
  let historyPage = 0, historyRequest = 0;
  async function loadHistory(reset) {
    const request = ++historyRequest;
    const page = reset ? 0 : historyPage;
    const more = historyPanel.querySelector('button');
    const list = historyPanel.querySelector('ul');
    const status = historyPanel.querySelector('[role=status]');
    more.disabled = true;
    if (reset) { list.replaceChildren(); historyPage = 0; }
    const {data,error} = await supabase.from('daily_checkins').select('checkin_day,entry')
      .eq('student_id',enrollment.id).order('checkin_day',{ascending:false,nullsFirst:false}).range(page,page+14);
    if (request !== historyRequest) return;
    more.disabled = false;
    if (error) { status.textContent = 'History could not be loaded.'; more.hidden = false; return; }
    for (const row of data.slice(0,14)) {
      const item = document.createElement('li');
      const date = row.checkin_day || row.entry.savedAt;
      item.textContent = [date,moodLabels[row.entry.mood],row.entry.notes].filter(Boolean).join(' · ');
      list.append(item);
    }
    historyPage = page + Math.min(14,data.length);
    status.textContent = historyPage ? '' : 'No check-ins saved yet.';
    more.hidden = data.length <= 14;
  }
  if (enrollment) {
    const saved = state.checkin.savedAt;
    if (!saved || !/^\d{4}-\d\d-\d\dT/.test(saved) ||
        easternDate.format(new Date(saved)) !== easternDate.format(new Date())) {
      state.checkin = {mood:'',notes:'',savedAt:''};
    }
    historyPanel.hidden = false;
    historyPanel.ontoggle = () => { if (historyPanel.open) loadHistory(true); };
    historyPanel.querySelector('button').onclick = () => loadHistory(false);
  }


const toast = message => showToast(el('bflToast'), { messageElement: el('bflToastBody'), message, delay: 2700 });
  configureGoalForm(el('bflGoalCategory'), el('bflGoalName'));
  function renderGoals(){
    el('bflGoalCards').innerHTML=state.goals.filter(g => includesGoal(g.category)).map(g=>{
      const done=number(g.done,0,999), target=Math.max(1,number(g.target,1,999));
      const percent=Math.min(100,Math.round(done/target*100));
      const finished=done>=target;
      const loggedToday = member && g.unit === 'days' && g.loggedToday;
      return `<article class="bfl-goal-card">
        <div><span class="bfl-goal-category">${escapeHtml(g.category)}</span>
        <h3 class="bfl-goal-title">${escapeHtml(g.name)}</h3>
        <p class="bfl-goal-description">${escapeHtml(g.description)}</p></div>
        <div class="bfl-goal-tracking">
          <div class="bfl-goal-track" role="progressbar" aria-label="${escapeHtml(g.name)} progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><div class="bfl-goal-fill" style="width:${percent}%"></div></div>
          <div class="bfl-goal-stat"><strong>${done} of ${target} ${escapeHtml(g.unit)}</strong><span>${percent}%</span></div>
          <div class="bfl-goal-actions">${finished ? `<span class="bfl-goal-complete">Goal complete <i class="bi bi-check-lg" aria-hidden="true"></i></span>` : `<button type="button" class="bfl-solid-button" data-add-goal="${escapeHtml(g.id)}" ${loggedToday ? 'disabled' : ''}>${loggedToday ? 'Logged today' : '+1 progress'}</button>`}
          <button type="button" class="bfl-goal-edit" data-edit-goal="${escapeHtml(g.id)}">Edit goal</button>
          ${member ? '<button type="button" class="bfl-goal-edit" data-archive-goal="'+escapeHtml(g.id)+'">Archive goal</button>' : ''}</div>
        </div></article>`;
    }).join('');
  }
  function renderGrades(){
    const grades=[['Mathematics','math'],['Language Arts','language'],['Science','science']];
    el('bflGradesList').innerHTML=grades.map(([label,key])=>{
      const grade=number(state.grades[key],0,100);
      return `<div class="bfl-grade-row"><span class="bfl-grade-name">${label}</span><span class="bfl-grade-value">${state.grades[key] == null ? '—' : grade+'%'}</span><div class="bfl-grade-track" role="progressbar" aria-label="${label} percentage" aria-valuenow="${grade}" aria-valuemin="0" aria-valuemax="100"><div class="bfl-grade-fill" style="width:${grade}%"></div></div></div>`;
    }).join('');
  }
  function renderCheckin(){
    document.querySelectorAll('[data-mood]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.mood===state.checkin.mood)));
    el('bflCheckinNotes').value=state.checkin.notes||'';
    const saved = state.checkin.savedAt;
    el('bflCheckinStatus').textContent=saved?'Last saved: '+(member && saved.includes('T') ? new Date(saved).toLocaleString() : saved):'';
  }
  let editing = null;
  const goalModal = bootstrap.Modal.getOrCreateInstance(el('bflGoalModal'));
  const gradeModal = bootstrap.Modal.getOrCreateInstance(el('bflGradeModal'));
  function openGoal(id=null){
    editing=id;
    const goal=state.goals.find(g=>g.id===id);
    el('bflGoalModalTitle').textContent=goal?'Edit your goal.':'Start with one small action.';
    el('bflGoalEditFields').hidden = !goal;
    el('bflGoalTarget').max = goal ? Math.max(20, goal.target) : 20;
    el('bflGoalName').value=goal?.name||'';
    el('bflGoalDescription').value=goal?.description||'A small action, practiced consistently.';
    el('bflGoalCategory').value=goal?.category || el('bflGoalCategory').options[0].value;
    el('bflGoalDone').value=goal?.done??0;
    el('bflGoalDone').readOnly = Boolean(member);
    el('bflGoalTarget').value=goal?.target??5;
    const unit = goal?.unit || 'days';
    const unitSelect = el('bflGoalUnit');
    if (![...unitSelect.options].some(option => option.value === unit)) unitSelect.add(new Option(unit, unit));
    unitSelect.value = unit;
    goalModal.show();
  }
  el('bflSetGoal').addEventListener('click',()=>{
    if(state.goals.length>=15){toast('You can track up to 15 goals.');return;}
    openGoal();
  });
  el('bflGoalCards').addEventListener('click', async e=>{
    const archive = e.target.closest('[data-archive-goal]');
    if (archive && enrollment) {
      const goal = state.goals.find(g => g.id === archive.dataset.archiveGoal);
      if (!goal || !confirm('Archive “' + goal.name + '” and keep its progress history?')) return;
      archive.disabled = true;
      const {done,loggedToday,...definition} = goal;
      const {error} = await supabase.rpc('archive_goal',{p_student:enrollment.id,p_goal:goal.id,p_expected:definition});
      if (error) { toast('Archive could not be confirmed. Refresh and try again.'); archive.disabled = false; }
      else location.reload();
      return;
    }
    const add=e.target.closest('[data-add-goal]');
    const edit=e.target.closest('[data-edit-goal]');
    if(add){const goal=state.goals.find(g=>g.id===add.dataset.addGoal);if(!goal)return;
      if (member) {
        add.disabled = true;
        if (!await logGoalProgress(goal)) return;
      } else {
        goal.done=Math.min(goal.target,number(goal.done,0,999)+1);
        if (!await persist()) return;
      }
      renderGoals();toast('Goal progress updated.');}
    if(edit)openGoal(edit.dataset.editGoal);
  });
  el('bflGoalForm').addEventListener('submit',async e=>{
    e.preventDefault();
    if (!e.target.reportValidity()) return;
    const done=number(el('bflGoalDone').value,0,999), target=number(el('bflGoalTarget').value,1,Number(el('bflGoalTarget').max));
    const item={id:editing||('goal-'+Date.now().toString(36)),name:el('bflGoalName').value.trim(),
      category:el('bflGoalCategory').value,description:el('bflGoalDescription').value.trim()||'A small action, practiced consistently.',
      done:Math.min(done,target),target,unit:el('bflGoalUnit').value.trim()};
    if(!item.name||!item.unit){e.target.reportValidity();return;}
    if (!await saveProgressItem(state, 'goal', item)) return;
    renderGoals();goalModal.hide();toast('Goal saved.');
  });
  document.querySelectorAll('[data-mood]').forEach(button=>button.addEventListener('click',()=>{
    state.checkin.mood=button.dataset.mood;
    document.querySelectorAll('[data-mood]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  }));
  el('bflSaveCheckin').addEventListener('click',async ()=>{
    const checkin = {...state.checkin, notes: el('bflCheckinNotes').value.trim(),
      savedAt: member ? new Date().toISOString() : new Date().toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})};
    if (!await saveProgressItem(state, 'checkin', checkin)) return;renderCheckin();toast('Check-in saved.');
    if (enrollment && historyPanel.open) loadHistory(true);
  });
  el('bflUpdateGrades').addEventListener('click',()=>{
    el('bflGradeMath').value=state.grades.math;
    el('bflGradeLanguage').value=state.grades.language;
    el('bflGradeScience').value=state.grades.science;
    gradeModal.show();
  });
  el('bflGradeForm').addEventListener('submit',async e=>{
    e.preventDefault();const grades={math:number(el('bflGradeMath').value,0,100),language:number(el('bflGradeLanguage').value,0,100),science:number(el('bflGradeScience').value,0,100)};
    if (!await saveProgressItem(state, 'grades', grades)) return;renderGrades();gradeModal.hide();toast('Grades updated.');
  });
  renderGoals();renderGrades();renderCheckin();
  if (enrollment) {
    const archive = el('goalArchive');
    archive.hidden = false;
    const list = archive.querySelector('ul');
    const more = archive.querySelector('button');
    const status = archive.querySelector('[role=status]');
    let offset = 0;
    async function loadArchived() {
      if (more.disabled) return;
      more.disabled = true;
      const {data,error} = await supabase.from('archived_goals').select('definition,weekly_done')
        .eq('student_id',enrollment.id).order('archived_at',{ascending:false}).order('goal_id').range(offset,offset+25);
      more.disabled = false;
      if (error) { status.textContent = 'Archived goals could not be loaded.'; more.hidden = false; return; }
      status.textContent = !offset && !data.length ? 'No archived goals yet.' : '';
      for (const row of data.slice(0,25)) {
        const item = document.createElement('li');
        const goal = row.definition;
        item.textContent = goal.name + ' · ' + row.weekly_done + ' of ' + goal.target + ' ' + goal.unit + ' in the week archived';
        list.append(item);
        offset++;
      }
      more.hidden = data.length <= 25;
    }
    archive.ontoggle = () => { if (archive.open && !offset) loadArchived(); };
    more.onclick = loadArchived;
  }
  if (enrollment) watchGoalCalendar(new Map([[enrollment.id, () => state.goals]]), renderGoals);
})();
