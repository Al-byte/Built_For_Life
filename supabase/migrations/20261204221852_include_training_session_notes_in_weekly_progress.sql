create or replace view public.training_pilot_progress with (security_invoker = true) as
select w.*, sessions.logged_sessions, sessions.session_notes
from public.training_pilot_weeks w
cross join lateral (
  select count(*)::integer as logged_sessions,
    coalesce(jsonb_agg(jsonb_build_object(
      'session_number', l.session_number,
      'activity_note', l.activity_note
    ) order by l.session_number) filter (where w.available), '[]'::jsonb) as session_notes
  from public.training_activity_logs l
  where l.student_id = w.student_id and l.week = w.week
) sessions;
