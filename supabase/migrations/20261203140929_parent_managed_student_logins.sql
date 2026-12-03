alter table public.student_enrollments
  add column login_id uuid unique references auth.users(id) on delete set null,
  add column student_username text;

-- Bind the new Auth identity and the selected enrollment in the same transaction.
create function bfl_private.bind_student_login() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.student_enrollments
     set login_id = new.id, student_username = split_part(new.email, '@', 1)
   where id = (new.raw_app_meta_data->>'enrollment_id')::uuid
     and parent_id = (new.raw_app_meta_data->>'parent_id')::uuid
     and login_id is null;
  if not found then raise exception 'Student login could not be linked'; end if;
  return new;
end;
$$;
revoke all on function bfl_private.bind_student_login() from public, anon, authenticated;
create trigger bind_student_login after insert on auth.users for each row
when (new.raw_app_meta_data->>'account_type' = 'student')
execute function bfl_private.bind_student_login();

create policy read_linked_student on public.student_enrollments for select to authenticated
using (login_id = (select auth.uid()));
create policy parent_enrollment_only on public.student_enrollments as restrictive for insert to authenticated
with check (coalesce((select auth.jwt())->'app_metadata'->>'account_type','') <> 'student');

create or replace view public.student_pathways with (security_invoker = true) as
select parent_id, case
  when birth_date + interval '18 years' <= (now() at time zone 'UTC')::date then null
  when birth_date + interval '15 years' <= (now() at time zone 'UTC')::date then '15–17'
  when birth_date + interval '12 years' <= (now() at time zone 'UTC')::date then '12–14'
  when birth_date + interval '9 years' <= (now() at time zone 'UTC')::date then '9–11'
  when birth_date + interval '6 years' <= (now() at time zone 'UTC')::date then '6–8'
end as pathway, program, id, student_name, created_at, student_username from public.student_enrollments;

create policy student_read_records on public.member_records for select to authenticated
using (student_id in (select id from public.student_enrollments where login_id = (select auth.uid())));
create policy student_create_records on public.member_records for insert to authenticated
with check (student_id in (select id from public.student_enrollments where login_id = (select auth.uid())));
create policy student_update_records on public.member_records for update to authenticated
using (student_id in (select id from public.student_enrollments where login_id = (select auth.uid())))
with check (student_id in (select id from public.student_enrollments where login_id = (select auth.uid())));
create policy student_submit_feedback on public.member_feedback for insert to authenticated
with check (student_id in (select id from public.student_enrollments where login_id = (select auth.uid())));
