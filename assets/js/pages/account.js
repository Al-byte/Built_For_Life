/**
 * BFL page module: account
 * Member authentication and local demo controls.
 */
import { initializeNavigation } from '../navigation.js';
import { readJson, writeJson, member, roles, profile } from '../member-store.js';

initializeNavigation('account');

const authStatus = document.getElementById('bflAuthStatus');
const signInForm = document.getElementById('bflSignIn');
const memberActions = document.getElementById('bflMemberActions');

async function initializeMemberAccount() {
  const { supabase } = await import('../supabase-client.js');
  const recovery = document.getElementById('bflRecovery');
  recovery.open = location.hash === '#bflRecovery';
  supabase.auth.onAuthStateChange((_event, session) => {
    recovery.hidden = Boolean(session);
    signInForm.hidden = Boolean(session);
    memberActions.hidden = !session;
    authStatus.textContent = session
      ? `Signed in as ${session.user.email}.`
      : 'Sign in with your member email and password.';
    if (session) signInForm.reset();
  });

  const recoveryForm = document.getElementById('bflRecoveryForm');
  const passwordForm = document.getElementById('bflSetPassword');
  function handlePasswordForm(form, action) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = form.querySelector('button');
      const status = form.querySelector('[role="status"]');
      if (button.disabled) return;
      button.disabled = true;
      status.textContent = 'Working…';
      try {
        status.textContent = await action();
        form.reset();
      } catch (error) {
        status.textContent = error.message || 'Unable to complete this request. Please try again.';
      } finally {
        button.disabled = false;
      }
    });
  }
  handlePasswordForm(recoveryForm, async () => {
    const email = document.getElementById('bflRecoveryEmail').value.trim();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin + location.pathname
    });
    if (error) throw error;
    return 'If this email has a member account, check your inbox for a password link.';
  });
  handlePasswordForm(passwordForm, async () => {
    const password = document.getElementById('bflNewPassword').value;
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    return 'Password saved. You can now sign in with your Built For Life password.';
  });

  signInForm.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = signInForm.querySelector('button');
    if (submit.disabled) return;
    submit.disabled = true;
    authStatus.textContent = 'Signing in…';
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: document.getElementById('bflEmail').value.trim(),
        password: document.getElementById('bflPassword').value
      });
      if (error) throw error;
    } catch (error) {
      authStatus.textContent = error.code === 'invalid_credentials'
        ? 'Sign-in failed. Check your email and password.'
        : 'Unable to sign in. Please try again.';
    } finally {
      submit.disabled = false;
    }
  });

  const confirmSignOut = document.getElementById('bflConfirmSignOut');
  confirmSignOut.addEventListener('click', async () => {
    confirmSignOut.disabled = true;
    try {
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch {
      authStatus.textContent = 'Unable to sign out. Please try again.';
    } finally {
      confirmSignOut.disabled = false;
    }
  });
}

initializeMemberAccount().catch(() => {
  authStatus.textContent = 'Member sign-in is unavailable. Reload the page to try again.';
});

// Account-only demo behavior. Production roles and authorization must be enforced by Supabase.
    const BFL_DEMO_STORAGE_KEY = 'bfl-account-demo-v1';
    const bflDefaultDemo = { pathway: '6–8', role: 'Parent' };
    const bflDemoRoles = ['Parent', 'Mentee', 'Mentor', 'Administrator'];
    let bflDemo = { ...bflDefaultDemo };

    try {
      const saved = readJson(BFL_DEMO_STORAGE_KEY, {});
      if (['6–8', '9–11', '12–14', '15–17'].includes(saved.pathway)) bflDemo.pathway = saved.pathway;
      if (bflDemoRoles.includes(saved.role)) bflDemo.role = saved.role;
    } catch (error) {
      // Browser storage may be disabled; the prototype will still work during this visit.
    }

    const pathwayInput = document.getElementById('bflAgePathway');
    const roleValue = document.getElementById('bflDemoRole');
    const identityNote = document.getElementById('bflDemoIdentityNote');
    const statusMessage = document.getElementById('bflDemoStatus');

    function renderBflDemo() {
      pathwayInput.value = bflDemo.pathway;
      roleValue.textContent = member ? roles.join(', ') || 'Member' : bflDemo.role;
      identityNote.textContent = member ? "Member account" : `${bflDemo.role} demo · No real account`;
    }
    async function storeBflDemo() {
      return writeJson(BFL_DEMO_STORAGE_KEY, member ? {pathway: bflDemo.pathway} : bflDemo);
    }
    pathwayInput.addEventListener('change', async () => {
      bflDemo.pathway = pathwayInput.value;
      if (!await storeBflDemo()) return;
      statusMessage.textContent = 'Age pathway updated.';
    });
    document.getElementById('bflSwitchRole').addEventListener('click', async () => {
      const next = (bflDemoRoles.indexOf(bflDemo.role) + 1) % bflDemoRoles.length;
      bflDemo.role = bflDemoRoles[next];
      renderBflDemo();
      if (!await storeBflDemo()) return;
      statusMessage.textContent = `Switched to ${bflDemo.role} demo role.`;
    });
    document.getElementById('bflResetDemoData').addEventListener('click', async () => {
      if (member) return;
      bflDemo = { ...bflDefaultDemo };
      if (!await storeBflDemo()) return;
      renderBflDemo();
      statusMessage.textContent = 'Demo profile reset to its defaults.';
    });
    renderBflDemo();

if (member) {
  document.getElementById('accountDetailsTitle').textContent = profile?.display_name || 'Member';
  document.getElementById('bflSwitchRole').hidden = true;
  document.getElementById('prototypeControlsTitle').closest('section').hidden = true;
  roleValue.previousElementSibling.textContent = 'Assigned roles';
  document.querySelector('.bfl-account-row .bfl-account-value').textContent = readJson('bfl-membership-demo-v1', {}).plan || 'No plan selected';
}
