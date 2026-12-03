create function bfl_private.sync_student_username() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or new.email !~ '^[a-z0-9_]{3,30}@students\.bfl\.invalid$' then
    raise exception 'Invalid student login address';
  end if;
  update public.student_enrollments set student_username = split_part(new.email, '@', 1)
   where login_id = new.id;
  if not found then raise exception 'Student login is not linked'; end if;
  return new;
end;
$$;
revoke all on function bfl_private.sync_student_username() from public, anon, authenticated;
create trigger sync_student_username after update of email on auth.users for each row
when (old.email is distinct from new.email and old.raw_app_meta_data->>'account_type' = 'student')
execute function bfl_private.sync_student_username();
