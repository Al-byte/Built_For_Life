-- Four-week movement pilot. Use the latest of launch, enrollment, or the student's 15th birthday.
create view public.training_pilot_weeks with (security_invoker = true) as
select p.id as student_id, a.week, d.opens_on, d.opens_on <= current_date as available,
  case when d.opens_on <= current_date then a.title end as title,
  case when d.opens_on <= current_date then a.activity end as activity,
  case when d.opens_on <= current_date then a.sessions end as required_sessions
from public.student_pathways p
join public.student_enrollments e on e.id = p.id
cross join (values
  (1, 'Find your baseline', 'Take a comfortable walk or try another movement you enjoy. Log what you did and how it felt.', 1),
  (2, 'Build a routine', 'Choose a movement you enjoy. After each of three practice sessions, log what you practiced.', 3),
  (3, 'Practice control', 'Practice a familiar movement at a comfortable pace. Log one detail you focused on during each of two sessions.', 2),
  (4, 'Reflect and plan', 'Repeat a movement from Week 1. Log one change you noticed and one goal for next week.', 1)
) as a(week,title,activity,sessions)
cross join lateral (select greatest(date '2026-12-03', (e.created_at at time zone 'UTC')::date,
  (e.birth_date + interval '15 years')::date) + (a.week - 1) * 7 as opens_on) d
where p.pathway = '15–17' and p.program in ('Training','Both');

revoke all on public.training_pilot_weeks from public, anon, authenticated;
grant select on public.training_pilot_weeks to authenticated;

create table public.training_activity_logs (
  student_id uuid not null references public.student_enrollments(id) on delete cascade,
  week integer not null check (week between 1 and 4),
  session_number integer not null check (session_number between 1 and 3),
  activity_note text not null check (activity_note ~ '[^[:space:]]' and length(activity_note) <= 500),
  logged_at timestamptz not null default now(),
  primary key (student_id, week, session_number)
);
alter table public.training_activity_logs enable row level security;
revoke all on public.training_activity_logs from public, anon, authenticated;
grant select, insert (student_id,week,session_number,activity_note) on public.training_activity_logs to authenticated;
create policy read_family_training on public.training_activity_logs for select to authenticated
using (student_id in (select id from public.student_enrollments where parent_id = (select auth.uid()) or login_id = (select auth.uid())));
create policy log_own_open_training on public.training_activity_logs for insert to authenticated
with check (
  student_id in (select id from public.student_enrollments where login_id = (select auth.uid()))
  and exists (select from public.training_pilot_weeks w where w.student_id=training_activity_logs.student_id
    and w.week=training_activity_logs.week and w.available and session_number <= w.required_sessions)
);

create view public.training_pilot_progress with (security_invoker = true) as
select w.*, (select count(*)::int from public.training_activity_logs l
  where l.student_id=w.student_id and l.week=w.week) as logged_sessions
from public.training_pilot_weeks w;
revoke all on public.training_pilot_progress from public, anon, authenticated;
grant select on public.training_pilot_progress to authenticated;
