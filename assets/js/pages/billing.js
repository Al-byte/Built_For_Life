import { initializeNavigation } from '../navigation.js';
import { enrollment, isParent, isStudent, portalUrl } from '../member-store.js';

if (isStudent && enrollment) {
  location.replace(portalUrl('../dashboard.html'));
} else if (isParent && enrollment) {
  initializeNavigation('billing');
  document.getElementById('mainContent').hidden = false;
}
