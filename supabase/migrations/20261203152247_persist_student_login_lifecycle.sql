-- Auth may assign app metadata after inserting the user.
create trigger bind_student_login_metadata after update of raw_app_meta_data on auth.users
for each row when (old.raw_app_meta_data->>'account_type' is distinct from 'student'
                   and new.raw_app_meta_data->>'account_type' = 'student')
execute function bfl_private.bind_student_login();

-- Retain the earliest active identity for each unlinked enrollment.
with first_login as (
  select distinct on (e.id) e.id as enrollment_id, u.id, split_part(u.email,'@',1) as username
  from public.student_enrollments e join auth.users u
    on e.id::text = u.raw_app_meta_data->>'enrollment_id'
   and e.parent_id::text = u.raw_app_meta_data->>'parent_id'
  where e.login_id is null and u.deleted_at is null
    and u.raw_app_meta_data->>'account_type' = 'student'
    and u.email like '%@students.bfl.invalid'
  order by e.id, u.created_at, u.id
)
update public.student_enrollments e set login_id=f.id, student_username=f.username
from first_login f where e.id=f.enrollment_id and e.login_id is null;

-- The foreign key clears login_id on hard deletion.
create function bfl_private.clear_unlinked_username() returns trigger
language plpgsql set search_path='' as $$
begin new.student_username := null; return new; end;
$$;
create trigger clear_unlinked_username before update of login_id on public.student_enrollments
for each row when (new.login_id is null) execute function bfl_private.clear_unlinked_username();

-- Auth can also soft-delete users and anonymize their email in the same update.
drop trigger sync_student_username on auth.users;
create trigger sync_student_username after update of email on auth.users for each row
when (old.email is distinct from new.email and new.deleted_at is null
      and old.raw_app_meta_data->>'account_type' = 'student')
execute function bfl_private.sync_student_username();

create function bfl_private.unlink_deleted_student_login() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.student_enrollments set login_id=null where login_id=new.id;
  return new;
end;
$$;
revoke all on function bfl_private.unlink_deleted_student_login() from public, anon, authenticated;
create trigger unlink_deleted_student_login after update of deleted_at on auth.users
for each row when (old.deleted_at is null and new.deleted_at is not null)
execute function bfl_private.unlink_deleted_student_login();
