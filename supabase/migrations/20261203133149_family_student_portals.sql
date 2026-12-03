alter table public.student_enrollments
  add column id uuid not null default gen_random_uuid(),
  add column student_name text not null default 'Student 1' check (length(btrim(student_name)) between 1 and 80),
  add column created_at timestamptz not null default now();
alter table public.student_enrollments alter column student_name drop default;
alter table public.student_enrollments drop constraint student_enrollments_pkey,
  add primary key (id), add unique (parent_id, id);
grant insert (id, student_name), update (student_name) on public.student_enrollments to authenticated;
create policy rename_own_student on public.student_enrollments for update to authenticated
  using (parent_id = (select auth.uid())) with check (parent_id = (select auth.uid()));

alter table public.member_records add column student_id uuid,
  add foreign key (user_id, student_id) references public.student_enrollments(parent_id,id) on delete cascade;
update public.member_records r set student_id = e.id from public.student_enrollments e where r.user_id=e.parent_id;
alter table public.member_records drop constraint member_records_pkey,
  add unique nulls not distinct (user_id, student_id, section);
grant insert (student_id), update (student_id) on public.member_records to authenticated;
alter policy create_own_records on public.member_records with check (user_id = (select auth.uid()) and student_id is not null);
alter policy update_own_records on public.member_records with check (user_id = (select auth.uid()) and student_id is not null);

alter table public.member_feedback add column student_id uuid,
  add foreign key (user_id, student_id) references public.student_enrollments(parent_id,id) on delete cascade;
update public.member_feedback f set student_id = e.id from public.student_enrollments e where f.user_id=e.parent_id;
grant insert (student_id) on public.member_feedback to authenticated;

create function public.attach_pre_enrollment_records() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  update public.member_records set student_id = new.id
    where user_id = new.parent_id and student_id is null;
  return new;
end;
$$;
revoke all on function public.attach_pre_enrollment_records() from public, anon, authenticated;
create trigger attach_pre_enrollment_records after insert on public.student_enrollments
  for each row execute function public.attach_pre_enrollment_records();

create or replace view public.student_pathways with (security_invoker = true) as
select parent_id, case
  when birth_date + interval '18 years' <= (now() at time zone 'UTC')::date then null
  when birth_date + interval '15 years' <= (now() at time zone 'UTC')::date then '15–17'
  when birth_date + interval '12 years' <= (now() at time zone 'UTC')::date then '12–14'
  when birth_date + interval '9 years' <= (now() at time zone 'UTC')::date then '9–11'
  when birth_date + interval '6 years' <= (now() at time zone 'UTC')::date then '6–8'
end as pathway, program, id, student_name, created_at from public.student_enrollments;
