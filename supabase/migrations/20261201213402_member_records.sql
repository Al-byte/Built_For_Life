create table public.member_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  section text not null check (section in ('pathway','progress','lesson1','lesson2','plan_preview','huddle_practice','feedback_drafts')),
  value jsonb not null check (octet_length(value::text) <= 524288),
  version uuid not null,
  primary key (user_id, section)
);
alter table public.member_records enable row level security;
revoke all on public.member_records from public, anon, authenticated;
grant select, insert (user_id, section, value, version), update (value, version) on public.member_records to authenticated;
create policy read_own_records on public.member_records for select to authenticated using (user_id = (select auth.uid()));
create policy create_own_records on public.member_records for insert to authenticated with check (user_id = (select auth.uid()));
create policy update_own_records on public.member_records for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
