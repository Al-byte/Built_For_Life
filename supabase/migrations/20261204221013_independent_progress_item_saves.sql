-- Merge only the submitted field or goal into the latest student record.
create function public.save_progress_item(p_student uuid, p_part text, p_expected jsonb, p_value jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare
  parent uuid;
  saved jsonb;
  previous jsonb;
  slot integer;
  goals jsonb;
begin
  select parent_id into strict parent from public.student_enrollments
    where id=p_student and auth.uid() in (parent_id,login_id);
  if p_part is null or p_part not in ('goal','grades','checkin') or jsonb_typeof(p_value) is distinct from 'object'
    then raise exception 'Invalid progress item'; end if;
  insert into public.member_records(user_id,student_id,section,value,version)
    values(parent,p_student,'progress','{"goals":[],"grades":{},"checkin":{"mood":"","notes":"","savedAt":""}}',gen_random_uuid())
    on conflict(user_id,student_id,section) do nothing;
  select value into strict saved from public.member_records
    where user_id=parent and student_id=p_student and section='progress' for update;
  if p_part='goal' then
    if nullif(btrim(p_value->>'id'),'') is null then raise exception 'Missing goal ID'; end if;
    goals := coalesce(saved->'goals','[]'::jsonb);
    select elem - 'done' - 'loggedToday', pos::integer-1 into previous,slot
      from jsonb_array_elements(goals) with ordinality items(elem,pos) where elem->>'id'=p_value->>'id';
    p_value := p_value - 'done' - 'loggedToday';
    if previous = p_value then return; end if;
    if previous is distinct from p_expected then raise exception using errcode='P0001',message='progress_item_changed'; end if;
    if slot is null then
      if jsonb_array_length(goals)>=15 then raise exception 'Goal limit reached'; end if;
      goals := goals || jsonb_build_array(p_value);
    else goals := jsonb_set(goals,array[slot::text],p_value);
    end if;
    saved := jsonb_set(saved,'{goals}',goals);
  else
    previous := saved->p_part;
    if previous = p_value then return; end if;
    if previous is distinct from p_expected then raise exception using errcode='P0001',message='progress_item_changed'; end if;
    saved := jsonb_set(saved,array[p_part],p_value);
  end if;
  update public.member_records set value=saved, version=gen_random_uuid()
    where user_id=parent and student_id=p_student and section='progress';
end $$;
revoke all on function public.save_progress_item(uuid,text,jsonb,jsonb) from public,anon;
grant execute on function public.save_progress_item(uuid,text,jsonb,jsonb) to authenticated;
