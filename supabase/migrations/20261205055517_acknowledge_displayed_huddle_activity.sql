create function public.mark_huddle_read(p_student uuid,p_token text)
returns void language sql security invoker set search_path='' as $$
  insert into public.huddle_reads(student_id,token)
  select student_id,token from public.huddle_activity
  where student_id=p_student and token=p_token
  on conflict(viewer,student_id) do update set token=excluded.token;
$$;
revoke all on function public.mark_huddle_read(uuid,text) from public,anon;
grant execute on function public.mark_huddle_read(uuid,text) to authenticated;
