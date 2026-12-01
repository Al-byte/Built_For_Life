create table public.member_feedback (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (length(category) between 1 and 100),
  message text not null check (length(trim(message)) between 1 and 5000),
  created_at timestamptz not null default now()
);
create index member_feedback_user_idx on public.member_feedback(user_id);
alter table public.member_feedback enable row level security;
revoke all on public.member_feedback from public, anon, authenticated;
grant insert (id,user_id,category,message) on public.member_feedback to authenticated;
grant select on public.member_feedback to authenticated;
create policy submit_feedback on public.member_feedback for insert to authenticated with check (user_id = (select auth.uid()));
create policy read_feedback on public.member_feedback for select to authenticated using (
  user_id = (select auth.uid()) or (select exists (select 1 from public.user_roles where user_id = (select auth.uid()) and role = 'administrator'))
);
