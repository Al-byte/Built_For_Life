alter table public.student_enrollments add column program text not null check (program in ('Mentoring','Training','Both'));
grant insert (program) on public.student_enrollments to authenticated;
create or replace view public.student_pathways with (security_invoker = true) as
select parent_id, case
  when birth_date + interval '18 years' <= (now() at time zone 'UTC')::date then null
  when birth_date + interval '15 years' <= (now() at time zone 'UTC')::date then '15–17'
  when birth_date + interval '12 years' <= (now() at time zone 'UTC')::date then '12–14'
  when birth_date + interval '9 years' <= (now() at time zone 'UTC')::date then '9–11'
  when birth_date + interval '6 years' <= (now() at time zone 'UTC')::date then '6–8'
end as pathway, program from public.student_enrollments;
