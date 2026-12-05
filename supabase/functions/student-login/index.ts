import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
function reply(status: number, message: string) {
  return Response.json({ message }, { status, headers });
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return reply(405, 'Use POST.');
  const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return reply(401, 'Sign in again.');
  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: { user }, error: authError } = await admin.auth.getUser(token);
  if (authError || !user) return reply(401, 'Sign in again.');
  if (user.app_metadata.account_type === 'student') return reply(403, 'A parent account is required.');
  const body = await req.json().catch(() => null);
  if (body?.action === 'remove') {
    if (typeof body.studentId !== 'string' || typeof body.loginId !== 'string') {
      return reply(400, 'Choose an existing student login.');
    }
    const {data: child, error} = await admin.from('student_enrollments').select('login_id')
      .eq('id',body.studentId).eq('parent_id',user.id).maybeSingle();
    if (error || !child) return reply(403, 'This student is unavailable.');
    if (!child.login_id) return reply(200, 'Student login removed.');
    if (child.login_id !== body.loginId) return reply(409, 'The login changed. Refresh and try again.');
    const removed = await admin.auth.admin.deleteUser(child.login_id, true);
    if (removed.error) return reply(409, 'Removal could not be confirmed. Refresh and try again.');
    return reply(200, 'Student login removed.');
  }
  if (!body || typeof body.studentId !== 'string' || typeof body.username !== 'string' ||
      !/^[a-z0-9_]{3,30}$/.test(body.username) || typeof body.password !== 'string' ||
      (body.password.length > 0 && body.password.length < 8) || new TextEncoder().encode(body.password).length > 72) {
    return reply(400, 'Use a 3–30 character username and a password of at least 8 characters (up to 72 bytes).');
  }
  const { data: child, error } = await admin.from('student_enrollments')
    .select('login_id,student_username').eq('id', body.studentId).eq('parent_id', user.id).maybeSingle();
  if (error || !child) return reply(403, 'This student is unavailable.');
  if (body.previousUsername !== undefined && body.previousUsername !== child.student_username) {
    return reply(409, 'This login changed. Refresh the page before editing.');
  }
  if (child.login_id) {
    const changes: { email?: string; email_confirm?: boolean; password?: string } = {};
    if (body.username !== child.student_username) {
      changes.email = body.username + '@students.bfl.invalid';
      changes.email_confirm = true;
    }
    if (body.password) changes.password = body.password;
    if (!Object.keys(changes).length) return reply(400, 'Change the username or enter a new password.');
    const result = await admin.auth.admin.updateUserById(child.login_id, changes);
    if (result.error) {
      if (result.error.code === 'email_exists') return reply(409, 'That username is taken. Choose another.');
      return reply(400, 'Student login could not be updated. Check the username and password and try again.');
    }
  } else {
    if (!body.password) return reply(400, 'Enter a password to create this login.');
    const result = await admin.auth.admin.createUser({
      email: body.username + '@students.bfl.invalid', email_confirm: true, password: body.password,
      app_metadata: { account_type: 'student', parent_id: user.id, enrollment_id: body.studentId }
    });
    if (result.error) return reply(409, 'Login could not be created. Refresh and try a different username or password.');
  }
  return reply(200, 'Student login saved.');
});
