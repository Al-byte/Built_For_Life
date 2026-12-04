alter table public.member_feedback
  add column submitted_by uuid references auth.users(id) on delete set null;

-- Set the default separately so historical feedback keeps its unknown sender.
alter table public.member_feedback
  alter column submitted_by set default auth.uid(),
  add column submitter_role text generated always as (
    case
      when submitted_by is null then null
      when submitted_by = user_id then 'parent'
      else 'student'
    end
  ) stored;

create index member_feedback_submitted_by_idx on public.member_feedback (submitted_by);

create policy require_feedback_sender on public.member_feedback
  as restrictive for insert to authenticated
  with check (submitted_by = (select auth.uid()));

comment on column public.member_feedback.submitted_by is
  'Signed-in account that submitted the feedback. Null for legacy rows or deleted senders.';
