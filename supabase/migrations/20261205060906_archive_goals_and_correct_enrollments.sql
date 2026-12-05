create table public.archived_goals (
  student_id uuid not null references public.student_enrollments on delete cascade,
  goal_id text not null,
  definition jsonb not null,
  weekly_done integer not null,
  archived_at timestamptz not null default now(),
  primary key(student_id,goal_id)
);
alter table public.archived_goals enable row level security;
revoke all on public.archived_goals from public,anon,authenticated;
grant select on public.archived_goals to authenticated;
create policy family_reads_archived_goals on public.archived_goals for select to authenticated
using(student_id in (select id from public.student_enrollments where auth.uid() in(parent_id,login_id)));

create function bfl_private.archive_goal(p_student uuid,p_goal text,p_expected jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare rec public.member_records%rowtype; item jsonb; slot integer; total integer;
begin
  select r.* into strict rec from public.member_records r join public.student_enrollments e on e.id=r.student_id
    where r.student_id=p_student and r.section='progress' and auth.uid() in(e.parent_id,e.login_id) for update of r;
  select g,ord::integer-1 into item,slot from jsonb_array_elements(rec.value->'goals') with ordinality a(g,ord) where g->>'id'=p_goal;
  if item is null and exists(select from public.archived_goals where student_id=p_student and goal_id=p_goal) then return; end if;
  if item is null or (item-'done'-'loggedToday') is distinct from p_expected then raise exception 'Goal changed. Refresh and try again.'; end if;
  select least(coalesce(sum(amount),0),(item->>'target')::integer)::integer into total from public.goal_progress_entries
    where student_id=p_student and goal_id=p_goal and unit=item->>'unit'
    and week_start=date_trunc('week',now() at time zone 'America/New_York')::date;
  insert into public.archived_goals(student_id,goal_id,definition,weekly_done) values(p_student,p_goal,item,total);
  update public.member_records set value=jsonb_set(value,'{goals}',(value->'goals')-slot),version=gen_random_uuid()
    where student_id=p_student and section='progress';
end $$;

create function bfl_private.find_enrollments(p_email text)
returns table(id uuid, student_name text,birth_date date,program text)
language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from public.user_roles where user_id=auth.uid() and role='administrator') then raise insufficient_privilege; end if;
  return query select e.id,e.student_name,e.birth_date,e.program from public.student_enrollments e
    join auth.users u on u.id=e.parent_id where lower(u.email)=lower(btrim(p_email)) order by e.created_at,e.id;
end $$;

create function bfl_private.correct_enrollment(p_student uuid,p_birth date,p_program text,p_old_birth date,p_old_program text)
returns void language plpgsql security definer set search_path='' as $$
declare today date := (now() at time zone 'UTC')::date;
begin
  if not exists(select from public.user_roles where user_id=auth.uid() and role='administrator') then raise insufficient_privilege; end if;
  if p_birth is null or p_birth + interval '6 years' > today or p_birth + interval '18 years' <= today
    or p_program is null or p_program not in ('Training','Mentoring','Both') then raise exception 'Choose a valid program and an age from 6 through 17.'; end if;
  update public.student_enrollments set birth_date=p_birth,program=p_program
    where id=p_student and birth_date=p_old_birth and program=p_old_program;
  if not found then raise exception 'Enrollment changed. Find the family again.'; end if;
end $$;

create function public.archive_goal(p_student uuid,p_goal text,p_expected jsonb)
returns void language sql security invoker set search_path='' as $$ select bfl_private.archive_goal(p_student,p_goal,p_expected) $$;
create function public.find_enrollments(p_email text)
returns table(id uuid,student_name text,birth_date date,program text)
language sql security invoker set search_path='' as $$ select * from bfl_private.find_enrollments(p_email) $$;
create function public.correct_enrollment(p_student uuid,p_birth date,p_program text,p_old_birth date,p_old_program text)
returns void language sql security invoker set search_path='' as $$ select bfl_private.correct_enrollment(p_student,p_birth,p_program,p_old_birth,p_old_program) $$;
revoke all on function public.archive_goal(uuid,text,jsonb) from public,anon;
grant execute on function public.archive_goal(uuid,text,jsonb) to authenticated;
revoke all on function bfl_private.archive_goal(uuid,text,jsonb) from public,anon;
grant execute on function bfl_private.archive_goal(uuid,text,jsonb) to authenticated;
revoke all on function public.find_enrollments(text) from public,anon;
grant execute on function public.find_enrollments(text) to authenticated;
revoke all on function bfl_private.find_enrollments(text) from public,anon;
grant execute on function bfl_private.find_enrollments(text) to authenticated;
revoke all on function public.correct_enrollment(uuid,date,text,date,text) from public,anon;
grant execute on function public.correct_enrollment(uuid,date,text,date,text) to authenticated;
revoke all on function bfl_private.correct_enrollment(uuid,date,text,date,text) from public,anon;
grant execute on function bfl_private.correct_enrollment(uuid,date,text,date,text) to authenticated;
