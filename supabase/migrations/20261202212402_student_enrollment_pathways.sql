create table public.student_enrollments (
  parent_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  birth_date date not null
);
alter table public.student_enrollments enable row level security;
revoke all on public.student_enrollments from public, anon, authenticated;
grant select, insert (birth_date) on public.student_enrollments to authenticated;
create policy read_own_enrollment on public.student_enrollments for select to authenticated
  using (parent_id = (select auth.uid()));
create policy enroll_eligible_student on public.student_enrollments for insert to authenticated
  with check (parent_id = (select auth.uid())
    and birth_date + interval '6 years' <= (now() at time zone 'UTC')::date
    and birth_date + interval '18 years' > (now() at time zone 'UTC')::date);

create view public.student_pathways with (security_invoker = true) as
select parent_id, case
  when birth_date + interval '18 years' <= (now() at time zone 'UTC')::date then null
  when birth_date + interval '15 years' <= (now() at time zone 'UTC')::date then '15–17'
  when birth_date + interval '12 years' <= (now() at time zone 'UTC')::date then '12–14'
  when birth_date + interval '9 years' <= (now() at time zone 'UTC')::date then '9–11'
  when birth_date + interval '6 years' <= (now() at time zone 'UTC')::date then '6–8'
end as pathway from public.student_enrollments;
revoke all on public.student_pathways from public, anon, authenticated;
grant select on public.student_pathways to authenticated;
