create function public.validate_mentoring_lesson() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  pathway_key text;
  entry jsonb;
  previous jsonb := '{}'::jsonb;
begin
  select p.pathway into pathway_key
    from public.student_pathways p
    where p.id = new.student_id and p.parent_id = new.user_id
      and p.program in ('Mentoring', 'Both');
  if pathway_key is null then
    raise exception 'An active mentoring pathway is required.' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' then
    previous := old.value;
  end if;
  entry := new.value -> 'byPathway' -> pathway_key;
  if jsonb_typeof(entry -> 'reflection') is distinct from 'string'
     or (entry ->> 'reflection') !~ '[^[:space:]]'
     or (entry -> 'completed') is distinct from 'true'::jsonb then
    raise exception 'A completed lesson requires a written reflection.' using errcode = '23514';
  end if;

  -- Preserve earlier pathways and legacy fields while editing the current lesson.
  if (new.value - 'byPathway') is distinct from (previous - 'byPathway')
     or ((new.value -> 'byPathway') - pathway_key) is distinct from
        (coalesce(previous -> 'byPathway', '{}'::jsonb) - pathway_key) then
    raise exception 'Only the current pathway reflection can be changed.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.validate_mentoring_lesson() from public, anon, authenticated;

create trigger validate_mentoring_lesson
before insert or update of value on public.member_records
for each row when (new.section in ('lesson1', 'lesson2'))
execute function public.validate_mentoring_lesson();
