/**
 * BFL page module: account
 * Member authentication and local demo controls.
 */
import { initializeNavigation } from '../navigation.js';
import { studentPathway, hasEnrollment, enrollmentError } from '../student-pathway.js';
import { readJson, writeJson, member, roles, memberName, program, students, enrollment, portalUrl, isStudent, accountLabel, signInToPortal } from '../member-store.js';

initializeNavigation('account');

const authStatus = document.getElementById('bflAuthStatus');
const signInForm = document.getElementById('bflSignIn');
const memberActions = document.getElementById('bflMemberActions');

function addPasswordToggle(input) {
  const wrapper = document.createElement('div');
  wrapper.className = 'bfl-password-field';
  input.replaceWith(wrapper);
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', input.id);
  const icon = document.createElement('i');
  icon.setAttribute('aria-hidden', 'true');
  toggle.append(icon);
  wrapper.append(input, toggle);

  function setVisible(visible) {
    input.type = visible ? 'text' : 'password';
    toggle.title = visible ? 'Hide password' : 'Show password';
    toggle.setAttribute('aria-label', toggle.title);
    icon.className = visible ? 'bi bi-eye-slash' : 'bi bi-eye';
  }
  setVisible(false);
  toggle.addEventListener('click', () => setVisible(input.type === 'password'));
  input.form.addEventListener('reset', () => setVisible(false));
  return () => setVisible(false);
}

document.querySelectorAll('input[type="password"]').forEach(addPasswordToggle);

async function initializeMemberAccount() {
  const { supabase } = await import('../supabase-client.js');
  const enrollmentForm = document.getElementById('enrollment');
  const studentName = document.getElementById('studentName');
  const family = document.getElementById('familyStudents');
  const createdDialog = document.getElementById('studentLoginCreated');
  let dismissTimer;
  family.hidden = isStudent || !students.length || enrollmentError;
  for (const child of isStudent ? [] : students) {
    const item = document.createElement('li');
    item.className = 'mb-3';
    const link = document.createElement('a');
    link.href = portalUrl('../dashboard.html', child.id);
    link.textContent = child.student_name + ' · ' + (child.pathway ? 'Ages ' + child.pathway : 'Outside program age range') + ' · ' + child.program;
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Edit student name';
    const rename = document.createElement('form');
    const input = document.createElement('input');
    input.className = 'form-control my-2';
    input.setAttribute('aria-label', 'Student name or nickname');
    input.required = true;
    input.maxLength = 80;
    input.value = child.student_name;
    const save = document.createElement('button');
    save.className = 'bfl-account-outline';
    save.textContent = 'Save name';
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    rename.append(input, save, message);
    rename.addEventListener('submit', async event => {
      event.preventDefault();
      if (!input.value.trim()) { input.focus(); return; }
      save.disabled = true;
      try {
        const { error } = await supabase.from('student_enrollments').update({student_name: input.value.trim()})
          .eq('id', child.id).eq('parent_id', member.id).select('id').single();
        if (error) throw error;
        location.reload();
      } catch { message.textContent = 'Unable to save this name. Please try again.'; }
      finally { save.disabled = false; }
    });
    details.append(summary, rename);
    const credentials = document.createElement('details');
    const loginSummary = document.createElement('summary');
    const form = document.createElement('form');
    form.innerHTML = `<label class="d-block my-2">Student username
      <input class="form-control" name="username" required pattern="[A-Za-z0-9_]{3,30}" maxlength="30" autocomplete="off" spellcheck="false">
      <small>3–30 letters, numbers, or underscores.</small></label>
      <label class="d-block mt-2" for="password-${child.id}">New student password</label>
      <input class="form-control" id="password-${child.id}" type="password" name="password" minlength="8" autocomplete="new-password">
      <small class="bfl-password-hint" hidden>Leave blank to keep the current password.</small>
      <button type="submit" class="bfl-account-outline mt-2">Save student login</button><p role="status"></p>`;
    const username = form.elements.namedItem('username');
    const password = form.elements.password;
    const hidePassword = addPasswordToggle(password);
    const button = form.querySelector('button[type="submit"]');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'bfl-account-outline mt-2';
    remove.textContent = 'Remove student login';
    let displayedLogin;
    credentials.addEventListener('toggle', async () => {
      displayedLogin = null;
      remove.disabled = true;
      if (!credentials.open || !child.student_username) return;
      const {data} = await supabase.from('student_enrollments').select('login_id')
        .eq('id',child.id).eq('student_username',child.student_username).maybeSingle();
      displayedLogin = data?.login_id;
      remove.disabled = !displayedLogin;
    });
    remove.onclick = async () => {
      if (!displayedLogin || !confirm('Remove the login for ' + child.student_name + '? Their enrollment and saved progress will stay in your parent portal.')) return;
      button.disabled = remove.disabled = true;
      try {
        const {error} = await supabase.functions.invoke('student-login', {body:{
          action:'remove', studentId:child.id, loginId:displayedLogin
        }});
        if (error) throw error;
        location.reload();
      } catch {
        form.querySelector('[role=status]').textContent = 'Removal could not be confirmed. Refresh before trying again.';
        button.disabled = false;
      }
    };
    function renderLoginForm() {
      const editing = Boolean(child.student_username);
      remove.hidden = !editing;
      username.value = child.student_username || '';
      password.required = !editing;
      form.querySelector('.bfl-password-hint').hidden = !editing;
      loginSummary.textContent = editing ? 'Edit student login' : 'Create student login';
      button.textContent = editing ? 'Save changes' : 'Save student login';
    }
    renderLoginForm();
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const status = form.querySelector('[role="status"]');
      if (button.disabled) return;
      button.disabled = true;
      const nextUsername = username.value.trim().toLowerCase();
      const created = !child.student_username;
      try {
        const { error } = await supabase.functions.invoke('student-login', { body: {
          studentId: child.id, previousUsername: child.student_username || null, username: nextUsername, password: password.value
        } });
        if (error) {
          const response = await error.context?.json?.();
          throw new Error(response?.message || 'Unable to save the student login.');
        }
        child.student_username = nextUsername;
        password.value = '';
        hidePassword();
        renderLoginForm();
        status.textContent = created ? '' : 'Student login updated.';
        if (created) {
          credentials.open = false;
          loginSummary.focus();
          createdDialog.showModal();
          clearTimeout(dismissTimer);
          dismissTimer = setTimeout(() => createdDialog.close(), 3000);
        }
      } catch (error) { status.textContent = error.message || 'Unable to save. Please try again.'; }
      finally { button.disabled = false; }
    });
    credentials.append(loginSummary, form, remove);
    item.append(link, details, credentials);
    document.getElementById('familyStudentList').append(item);
  }
  document.getElementById('enrollmentReceipt').hidden = isStudent || !(hasEnrollment && location.hash === '#enrollment-complete');
  enrollmentForm.hidden = isStudent || !member || hasEnrollment || enrollmentError;
  document.getElementById('addStudent').addEventListener('click', () => {
    enrollmentForm.hidden = false;
    studentName.focus();
  });
  const newStudentId = crypto.randomUUID();
  const birthday = document.getElementById('studentBirthday');
  function anniversary(years) {
    const date = new Date(birthday.value + 'T00:00:00Z');
    const month = date.getUTCMonth();
    date.setUTCFullYear(date.getUTCFullYear() + years);
    if (date.getUTCMonth() !== month) date.setUTCDate(0);
    return date.toISOString().slice(0, 10);
  }
  birthday.addEventListener('input', () => birthday.setCustomValidity(''));
  enrollmentForm.addEventListener('submit', async event => {
    event.preventDefault();
    const today = new Date().toISOString().slice(0, 10);
    if (!studentName.value.trim()) { studentName.focus(); return; }
    if (anniversary(6) > today || anniversary(18) <= today) {
      birthday.setCustomValidity('Students must be 6 through 17 years old to enroll.');
      birthday.reportValidity();
      return;
    }
    const button = enrollmentForm.querySelector('button');
    const status = enrollmentForm.querySelector('[role="status"]');
    if (button.disabled) return;
    button.disabled = true;
    try {
      const row = {id: newStudentId, student_name: studentName.value.trim(), birth_date: birthday.value, program: document.getElementById('studentProgram').value};
      const { error } = await supabase.from('student_enrollments').insert(row);
      if (error && error.code !== '23505') {
        status.textContent = error.code === '42501' || error.code === '22008'
          ? 'Enter a birthday for a student aged 6 through 17.'
          : 'Enrollment could not be saved. Please try again.';
        return;
      }
      location.assign(portalUrl('account.html#enrollment-complete', newStudentId));
    } catch {
      status.textContent = 'Enrollment could not be saved. Please try again.';
    } finally {
      button.disabled = false;
    }
  });
  const recovery = document.getElementById('bflRecovery');
  recovery.open = location.hash === '#bflRecovery';
  supabase.auth.onAuthStateChange((_event, session) => {
    recovery.hidden = Boolean(session);
    signInForm.hidden = Boolean(session);
    memberActions.hidden = !session;
    authStatus.textContent = session
      ? `Signed in as ${isStudent ? enrollment?.student_name || 'student' : session.user.email}.`
      : 'Sign in with your parent email or student username and password.';
    if (session) signInForm.reset();
  });

  const recoveryForm = document.getElementById('bflRecoveryForm');
  const passwordForm = document.getElementById('bflSetPassword');
  function handlePasswordForm(form, action) {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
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
    const submit = signInForm.querySelector('button[type="submit"]');
    if (submit.disabled) return;
    submit.disabled = true;
    authStatus.textContent = 'Signing in…';
    try {
      const login = document.getElementById('bflEmail').value.trim().toLowerCase();
      await signInToPortal({
        email: login.includes('@') ? login : login + '@students.bfl.invalid',
        password: document.getElementById('bflPassword').value
      });
    } catch (error) {
      authStatus.textContent = error.code === 'invalid_credentials'
        ? 'Sign-in failed. Check your email or username and password.'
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
    pathwayInput.hidden = Boolean(member);
    const roleValue = document.getElementById('bflDemoRole');
    const identityNote = document.getElementById('bflDemoIdentityNote');
    const statusMessage = document.getElementById('bflDemoStatus');

    function renderBflDemo() {
      pathwayInput.value = bflDemo.pathway;
      roleValue.textContent = member ? roles.join(', ') || 'Member' : bflDemo.role;
      identityNote.textContent = accountLabel || `${bflDemo.role} demo · No real account`;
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
  if (roles.includes('administrator') && !isStudent) {
    import('../portal-admin.js').then(module => module.initializePortalAdmin());
  }
  document.getElementById('memberAccountTitle').textContent = accountLabel;
  document.querySelector('.bfl-welcome').textContent = isStudent
    ? 'View your student profile and manage your password.'
    : 'Manage your children’s portals and student logins.';
  const assigned = document.createElement('span');
  assigned.textContent = studentPathway ? 'Ages ' + studentPathway + ' · ' + program : enrollmentError
    ? 'Unable to load enrollment. Refresh to try again.' : hasEnrollment
    ? 'Outside the program age range' : 'Complete student enrollment above';
  pathwayInput.replaceWith(assigned);
  document.getElementById('accountDetailsTitle').textContent = memberName() || 'Member';
  document.getElementById('bflSwitchRole').hidden = true;
  document.getElementById('prototypeControlsTitle').closest('section').hidden = true;
  roleValue.previousElementSibling.textContent = 'Assigned roles';
  document.querySelector('.bfl-account-row .bfl-account-value').textContent = readJson('bfl-membership-demo-v1', {}).plan || 'No plan selected';
}
