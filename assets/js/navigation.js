/**
 * Built For Life — shared navigation behavior.
 * Bootstrap's offcanvas and dropdowns remain managed by Bootstrap itself.
 * Each HTML page retains the same markup and breadcrumb; only the active
 * sidebar entry is selected here.
 */
import { enrollment, students, portalUrl, isStudent, accountLabel } from './member-store.js';
import { connectNextSteps } from './next-steps.js';
import { supabase } from './supabase-client.js';

const PAGE_LABELS = Object.freeze({
  dashboard: 'My dashboard',
  curriculum: 'Our curriculum',
  'weekly-playbook': 'Weekly playbook',
  'progress-goals': 'Progress & goals',
  huddle: 'The huddle',
  'plans-membership': 'Plans & membership',
  'help-faqs': 'Help & FAQs'
});

export function initializeNavigation(page) {
  initializeScrollingHeader();
  initializeNotifications(page);
  const currentPage = PAGE_LABELS[page] || null;
  const sidebar = document.getElementById('bflSidebar');
  const huddleLink = sidebar?.querySelector('[data-page="The huddle"]');
  if (huddleLink) {
    const dot = huddleLink.querySelector('.bfl-unread') || document.createElement('span');
    dot.className = 'bfl-unread';
    dot.setAttribute('aria-label', 'New activity');
    dot.hidden = true;
    huddleLink.append(dot);
    if (enrollment) {
      let latest = 0;
      const refresh = async () => {
        if (document.hidden) return;
        const request = ++latest;
        const {data} = await supabase.from('huddle_activity').select('unread')
          .eq('student_id', enrollment.id).maybeSingle();
        if (request === latest) dot.hidden = !data?.unread;
      };
      if (page !== 'huddle') refresh();
      document.addEventListener('bfl-huddle-read', refresh);
      window.addEventListener('focus', refresh);
      window.setInterval(refresh, 60000);
    }
  }
  for (const link of document.querySelectorAll('.bfl-nav-link')) {
    const active = currentPage !== null && link.dataset.page === currentPage;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }

  // Account is intentionally not a sidebar item. Keep its profile link
  // distinguishable without highlighting an unrelated sidebar link.
  if (page === 'account') {
    document.querySelectorAll('a[href$="account.html"]').forEach(link => {
      if (!link.classList.contains('bfl-nav-link')) link.setAttribute('aria-current', 'page');
    });
  }

  if (enrollment) {
    for (const link of document.querySelectorAll('a[href]')) {
      if (link.origin === location.origin && /\.html$/.test(link.pathname) && !link.getAttribute('href').startsWith('#')) {
        link.href = portalUrl(link.href);
      }
    }
  }
  if (accountLabel) {
    const bar = document.createElement('div');
    bar.className = 'bfl-student-switcher';
    const identity = document.createElement('strong');
    identity.textContent = accountLabel;
    bar.append(identity);
    if (isStudent && enrollment) bar.append(enrollment.student_name);
    if (!isStudent && enrollment) appendStudentSwitcher(bar);
    document.querySelector('.bfl-topbar').after(bar);
  }
  if (!sidebar) return;
  sidebar.addEventListener('click', (event) => {
    if (!event.target.closest('a[href]') || window.innerWidth >= 992) return;
    window.bootstrap?.Offcanvas?.getInstance(sidebar)?.hide();
  });
}

function initializeScrollingHeader() {
  const header = document.querySelector('.bfl-topbar');
  let anchor = window.scrollY;
  window.addEventListener('scroll', () => {
    const maxScroll = document.scrollingElement.scrollHeight - window.innerHeight;
    const position = Math.max(0, Math.min(window.scrollY, maxScroll));
    const distance = position - anchor;
    if (position > 0 && Math.abs(distance) < 8) return;
    header.classList.toggle('is-scrolled-away', position > 0 && distance > 0);
    anchor = position;
  }, { passive: true });
}

function appendStudentSwitcher(bar) {
    const label = document.createElement('label');
    label.htmlFor = 'activeStudent';
    label.textContent = 'Viewing student';
    const select = document.createElement('select');
    select.className = 'form-select';
    select.id = label.htmlFor;
    for (const child of students) {
      select.add(new Option(child.student_name + ' · ' + child.program, child.id));
    }
    select.value = enrollment.id;
    select.addEventListener('change', () => {
      const destination = portalUrl(location.href, select.value);
      destination.hash = '';
      location.assign(destination);
    });
    bar.append(label, select);
}


// One shared notification dialog for all member pages.
function initializeNotifications(page) {
  if (document.getElementById('bflNotificationsModal')) return;
  const playbookHref = page === 'dashboard'
    ? 'pages/weekly-playbook.html' : 'weekly-playbook.html';
  const modal = document.createElement('div');
  modal.className = 'modal fade bfl-notifications-modal';
  modal.id = 'bflNotificationsModal';
  modal.tabIndex = -1;
  modal.setAttribute('aria-labelledby', 'bflNotificationsTitle');
  modal.setAttribute('aria-hidden', 'true');
  modal.innerHTML = `
    <div class="modal-dialog modal-dialog-centered">
      <div class="modal-content">
        <div class="bfl-notifications-header">
          <p class="bfl-notifications-eyebrow">Demo notifications</p>
          <h2 id="bflNotificationsTitle">Your next steps.</h2>
          <button class="bfl-notifications-close" type="button" data-bs-dismiss="modal" aria-label="Close notifications"><i class="bi bi-x-lg" aria-hidden="true"></i></button>
        </div>
        <div class="bfl-notifications-body">
          <ul class="bfl-notifications-list">
            <li><h3>Week 2 is ready</h3><p>Put your gifts to work. Your next challenge is waiting.</p></li>
            <li><h3>Week 3 unlocks November 2</h3><p>Use the demo timeline to preview the next lesson.</p></li>
          </ul>
          <a class="bfl-notifications-playbook" href="${playbookHref}">Open playbook <i class="bi bi-arrow-right" aria-hidden="true"></i></a>
        </div>
      </div>
    </div>`;
  if (document.documentElement.dataset.program === 'Training') {
    modal.querySelector('.bfl-notifications-list').textContent = 'No new training notifications.';
    const link = modal.querySelector('.bfl-notifications-playbook');
    link.href = page === 'dashboard' ? 'pages/curriculum.html' : 'curriculum.html';
    link.textContent = 'Open training curriculum';
  }
  document.body.appendChild(modal);
  connectNextSteps(modal, page);
}
