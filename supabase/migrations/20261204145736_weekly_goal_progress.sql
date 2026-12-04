-- Existing counts carry into the rollout week without inventing activity dates.
create table public.goal_progress_entries (
  request_id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student_enrollments(id) on delete cascade,
  goal_id text not null,
  unit text not null,
  week_start date not null,
  activity_day date,
  amount integer not null check (amount > 0),
  check (activity_day is null or (activity_day between week_start and week_start + 6 and amount = 1))
);
create unique index goal_progress_one_day on public.goal_progress_entries (student_id,goal_id,activity_day)
  where unit = 'days' and activity_day is not null;
create index goal_progress_week on public.goal_progress_entries(student_id,week_start,goal_id);
alter table public.goal_progress_entries enable row level security;
revoke all on public.goal_progress_entries from public, anon, authenticated;
grant select on public.goal_progress_entries to authenticated;
create policy read_family_goal_entries on public.goal_progress_entries for select to authenticated
using (student_id in (select id from public.student_enrollments where parent_id = (select auth.uid()) or login_id = (select auth.uid())));

insert into public.goal_progress_entries(student_id,goal_id,unit,week_start,amount)
select r.student_id,g->>'id',g->>'unit',date_trunc('week',now() at time zone 'America/New_York')::date,(g->>'done')::int
from public.member_records r cross join lateral jsonb_array_elements(r.value->'goals') g
where r.section='progress' and r.student_id is not null and g->>'id' is not null and g->>'unit' is not null
  and case when g->>'done' ~ '^[0-9]{1,6}$' then (g->>'done')::int > 0 else false end;

create view public.current_week_goal_progress with (security_invoker=true) as
select student_id,goal_id,unit,sum(amount)::integer as done,
  coalesce(bool_or(activity_day = (now() at time zone 'America/New_York')::date),false) as logged_today
from public.goal_progress_entries
where week_start = date_trunc('week',now() at time zone 'America/New_York')::date
group by student_id,goal_id,unit;
revoke all on public.current_week_goal_progress from public, anon, authenticated;
grant select on public.current_week_goal_progress to authenticated;

create function bfl_private.log_goal_progress(p_student uuid,p_goal text,p_unit text,p_request uuid)
returns table(done integer, logged_today boolean)
language plpgsql security definer set search_path='' as $$
declare
  goal jsonb;
  today date := (now() at time zone 'America/New_York')::date;
  monday date := date_trunc('week',today::timestamp)::date;
  total integer;
begin
  -- Serialize taps and definition edits on this student's progress record.
  select g into goal from public.member_records r
    join public.student_enrollments e on e.id=r.student_id
    cross join lateral jsonb_array_elements(r.value->'goals') g
    where r.student_id=p_student and r.section='progress' and g->>'id'=p_goal
      and (e.parent_id=auth.uid() or e.login_id=auth.uid())
    for update of r;
  if goal is null or goal->>'unit' is distinct from p_unit then
    raise exception 'Goal is unavailable or changed. Refresh your goals.';
  end if;
  select coalesce(sum(x.amount),0) into total from public.goal_progress_entries x
    where x.student_id=p_student and x.goal_id=p_goal and x.unit=p_unit and x.week_start=monday;
  if total < (goal->>'target')::integer then
    insert into public.goal_progress_entries(request_id,student_id,goal_id,unit,week_start,activity_day,amount)
    values(p_request,p_student,p_goal,p_unit,monday,today,1) on conflict do nothing;
  end if;
  return query select coalesce(sum(x.amount),0)::integer,coalesce(bool_or(x.activity_day=today),false)
    from public.goal_progress_entries x where x.student_id=p_student and x.goal_id=p_goal
      and x.week_start=monday and x.unit=p_unit;
end $$;
revoke all on function bfl_private.log_goal_progress(uuid,text,text,uuid) from public,anon;
grant usage on schema bfl_private to authenticated;
grant execute on function bfl_private.log_goal_progress(uuid,text,text,uuid) to authenticated;
create function public.log_goal_progress(p_student uuid,p_goal text,p_unit text,p_request uuid)
returns table(done integer,logged_today boolean)
language sql security invoker set search_path='' as $$
  select * from bfl_private.log_goal_progress(p_student,p_goal,p_unit,p_request)
$$;
revoke all on function public.log_goal_progress(uuid,text,text,uuid) from public,anon;
grant execute on function public.log_goal_progress(uuid,text,text,uuid) to authenticated;
