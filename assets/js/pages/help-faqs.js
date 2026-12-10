/**
 * BFL page module: help-faqs
 * Member and guest interactions.
 */
import { initializeNavigation } from '../navigation.js';
import { showToast } from '../common.js';
import { supabase } from '../supabase-client.js';
import { readJson, writeJson, member, enrollment } from '../member-store.js';
import { studentPathway } from '../student-pathway.js';

initializeNavigation('help-faqs');

(() => {
  'use strict';
  const search = document.getElementById('bflFaqSearch');
  const group = member && [...document.querySelectorAll('[data-faq-phase]')]
    .find(section => section.dataset.faqPhase === studentPathway);
  const rows = group ? [...group.querySelectorAll('[data-faq-item]')] : [];
  const empty = document.getElementById('bflFaqEmpty');
  const status = document.getElementById('bflFaqSearchStatus');
  const normalize = value => String(value).normalize('NFKD').toLocaleLowerCase().trim();
  const updateSearch = () => {
    const query = normalize(search.value);
    let visible = 0;
    rows.forEach(row => {
      const isMatch = !query || normalize(row.textContent).includes(query);
      row.hidden = !isMatch;
      if (isMatch) visible++;
    });
    empty.hidden = visible !== 0;
    status.textContent = query ? `${visible} matching question${visible === 1 ? '' : 's'}` : `Showing all ${visible} questions`;
  };
  if (group) {
    group.hidden = false;
    document.getElementById('bflFaqSearchWrap').hidden = false;
    search.addEventListener('input', updateSearch);
    document.getElementById('bflFaqClear').addEventListener('click', () => {
      search.value = '';
      updateSearch();
      search.focus();
    });
    updateSearch();
  } else {
    document.getElementById('bflFaqNoPathway').hidden = false;
  }

  const feedbackModal = document.getElementById('bflFaqFeedbackModal');
  const feedbackForm = document.getElementById('bflFaqFeedbackForm');
  const feedbackMessage = document.getElementById('bflFaqFeedbackMessage');

  const submit = feedbackForm.querySelector('button[type="submit"]');
  const receipt = document.getElementById('bflFeedbackReceipt');
  let pending = null;
  if (member) {
    feedbackForm.querySelector('.text-secondary').textContent = 'Submit your feedback to Built For Life administrators. Please leave out sensitive information.';
    document.getElementById('bflFaqFeedbackTitle').textContent = 'Member feedback';
    submit.textContent = 'Submit feedback';
  }
  feedbackForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!feedbackForm.reportValidity()) return;
    const entry = {
      category: document.getElementById('bflFaqFeedbackType').value,
      message: feedbackMessage.value.trim(),
      savedAt: new Date().toISOString()
    };
    if (!entry.message) { feedbackMessage.focus(); return; }
    const key = 'bfl-faq-feedback-demo-v1';
    if (submit.disabled) return;
    submit.disabled = true;
    receipt.textContent = '';
    let saved = false;
    try {
      if (member) {
        if (!pending || pending.category !== entry.category || pending.message !== entry.message) {
          pending = {id:crypto.randomUUID(), user_id:enrollment.parent_id, student_id:enrollment.id, category:entry.category, message:entry.message};
        }
        const {error} = await supabase.from('member_feedback').insert(pending);
        saved = !error || error.code === '23505';
        if (saved) pending = null;
      } else {
        const entries = readJson(key, []);
        saved = await writeJson(key, [...entries, entry].slice(-30));
      }
    } catch { saved = false; }
    finally { submit.disabled = false; }
    if (saved) {
      receipt.textContent = member ? 'Feedback submitted. Thank you.' : 'Feedback draft saved in this browser.';
      receipt.classList.add('mt-3');
      bootstrap.Modal.getOrCreateInstance(feedbackModal).hide();
      feedbackForm.reset();
      return;
    }
    showToast(document.getElementById('bflFaqToast'), {
      messageElement: document.getElementById('bflFaqToastText'),
      message: 'Unable to save feedback. Please try again.',
      delay: 4700
    });
  });
})();
