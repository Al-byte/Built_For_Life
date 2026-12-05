create function public.validate_academic_snapshot() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  grades jsonb := new.value -> 'grades';
  subject text;
  percentage numeric;
begin
  if tg_op = 'UPDATE' then
    if grades is not distinct from (old.value -> 'grades') then return new; end if;
  elsif grades = '{}'::jsonb then
    -- A progress record may start with a goal or check-in before grades exist.
    return new;
  end if;

  if jsonb_typeof(grades) is distinct from 'object'
     or grades - array['math', 'language', 'science'] <> '{}'::jsonb then
    raise exception 'Invalid academic snapshot' using errcode = '23514';
  end if;
  foreach subject in array array['math', 'language', 'science'] loop
    if jsonb_typeof(grades -> subject) is distinct from 'number' then
      raise exception 'Each subject requires a percentage' using errcode = '23514';
    end if;
    percentage := (grades ->> subject)::numeric;
    if percentage < 0 or percentage > 100 or percentage <> trunc(percentage) then
      raise exception 'Grades must be whole percentages from 0 through 100' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function public.validate_academic_snapshot() from public, anon, authenticated;

create trigger validate_academic_snapshot
before insert or update of value on public.member_records
for each row when (new.section = 'progress')
execute function public.validate_academic_snapshot();
