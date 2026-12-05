create table public.daily_checkins (
  student_id uuid not null references public.student_enrollments(id) on delete cascade,
  checkin_day date,
  entry jsonb not null,
  unique nulls not distinct(student_id,checkin_day)
);
alter table public.daily_checkins enable row level security;
revoke all on public.daily_checkins from public,anon,authenticated;
grant select on public.daily_checkins to authenticated;
create policy family_reads_checkins on public.daily_checkins for select to authenticated
using(student_id in(select id from public.student_enrollments where auth.uid() in(parent_id,login_id)));

-- Older entries have browser-local timestamps and no reliable Eastern calendar day.
insert into public.daily_checkins(student_id,entry)
select student_id,value->'checkin' from public.member_records
where student_id is not null and section='progress' and coalesce(value->'checkin'->>'savedAt','')<>'';

create function bfl_private.record_daily_checkin() returns trigger
language plpgsql security definer set search_path='' as $$
declare entry jsonb := new.value->'checkin';
begin
  if tg_op='UPDATE' and entry is not distinct from old.value->'checkin' then return new; end if;
  if coalesce(entry->>'savedAt','')='' then return new; end if;
  insert into public.daily_checkins(student_id,checkin_day,entry)
  values(new.student_id,(statement_timestamp() at time zone 'America/New_York')::date,entry)
  on conflict(student_id,checkin_day) do update set entry=excluded.entry;
  return new;
end $$;
revoke all on function bfl_private.record_daily_checkin() from public,anon,authenticated;
create trigger record_daily_checkin after insert or update of value on public.member_records
for each row when(new.section='progress' and new.student_id is not null)
execute function bfl_private.record_daily_checkin();

alter table public.coach_publications add column withdrawn boolean not null default false,
  add column revision uuid;
update public.coach_publications set revision=id;
alter table public.coach_publications alter column revision set default gen_random_uuid(),
  alter column revision set not null;
alter policy member_reads_coach_content on public.coach_publications using (
  not withdrawn or exists(select from public.user_roles where user_id=(select auth.uid()) and role='administrator'));
create or replace view public.current_coach_publications with (security_invoker=true) as
select distinct on(kind) id,kind,title,body,published_at,revision from public.coach_publications
where not withdrawn order by kind,published_at desc,id desc;

create function bfl_private.revise_coach_message(p_id uuid,p_revision uuid,p_title text,p_body text,p_withdraw boolean)
returns void language plpgsql security definer set search_path='' as $$
declare post_key text := 'coach-'||p_id;
begin
  if not exists(select from public.user_roles where user_id=auth.uid() and role='administrator') then raise insufficient_privilege; end if;
  update public.coach_publications set
    title=case when p_withdraw then title else btrim(p_title) end,
    body=case when p_withdraw then body else btrim(p_body) end,
    withdrawn=p_withdraw, revision=gen_random_uuid()
    where id=p_id and revision=p_revision and not withdrawn;
  if not found then raise exception 'Message changed. Reload the published messages.'; end if;

  -- Student feeds can contain private interactions on a copy of a published post.
  -- Lock the same enrollment rows as huddle_action before modifying those feeds.
  perform e.id from public.student_enrollments e join public.member_records m on m.student_id=e.id
    where m.section='huddle_practice' and m.value @> jsonb_build_array(jsonb_build_object('id',post_key))
    order by e.id for update of e;
  update public.member_records m set version=gen_random_uuid(),value=(
    select coalesce(jsonb_agg(case when post->>'id'=post_key then post||jsonb_build_object('title',btrim(p_title),'body',btrim(p_body))
      else post end order by ord),'[]'::jsonb)
    from jsonb_array_elements(m.value) with ordinality a(post,ord)
    where not p_withdraw or post->>'id'<>post_key
  ) where section='huddle_practice' and m.value @> jsonb_build_array(jsonb_build_object('id',post_key));
end $$;
create function public.revise_coach_message(p_id uuid,p_revision uuid,p_title text,p_body text,p_withdraw boolean)
returns void language sql security invoker set search_path='' as $$ select bfl_private.revise_coach_message(p_id,p_revision,p_title,p_body,p_withdraw) $$;
revoke all on function bfl_private.revise_coach_message(uuid,uuid,text,text,boolean),public.revise_coach_message(uuid,uuid,text,text,boolean) from public,anon;
grant execute on function bfl_private.revise_coach_message(uuid,uuid,text,text,boolean),public.revise_coach_message(uuid,uuid,text,text,boolean) to authenticated;

create or replace view public.huddle_activity with (security_invoker=true) as
select e.id as student_id, v.token, r.token is distinct from v.token as unread
from public.student_enrollments e
left join public.member_records m on m.student_id=e.id and m.section='huddle_practice'
left join public.huddle_reads r on r.student_id=e.id and r.viewer=(select auth.uid())
cross join lateral (select concat_ws(':',coalesce(m.version::text,'welcome'),
 (select revision from public.current_coach_publications where kind='announcements'),
 (select revision from public.current_coach_publications where kind='weekly-challenge')) as token) v;

create or replace function bfl_private.huddle_action(p_student uuid, p_action text, p_post text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  child public.student_enrollments%rowtype;
  actor_name text;
  actor_role text;
  feed jsonb;
  post jsonb;
  idx integer;
  reply jsonb;
  reactors jsonb;
  old_count integer;
  body text := btrim(p_data->>'body');
  title text := btrim(p_data->>'title');
  seed constant jsonb := '[
    {"id":"welcome","author":"Coach Rodney","role":"Program director · 2 days ago","category":"announcements","title":"Welcome to the Built For Life community","body":"This is a place to grow together. Share your effort, celebrate someone else, and ask for support.\nOur standard: be respectful, protect each other’s privacy, and show up with purpose.","likes":8,"replies":[{"author":"Demo parent","text":"Love the focus on effort and accountability. Ready for this week!"}]},
    {"id":"weekly","author":"Coach Rodney","role":"Program director · Yesterday","category":"weekly-challenge","title":"What does showing up look like this week?","body":"A gift is a starting point. Production is what you do with it. Share one small action you will repeat this week to put your gifts to work.","likes":5,"replies":[]}
  ]';
begin
  if left(p_post,6)='coach-' then
    perform id from public.coach_publications where 'coach-'||id=p_post and not withdrawn for share;
    if not found then raise exception 'Conversation unavailable'; end if;
  end if;
  -- Lock before reading so simultaneous parent/student actions merge, including the first write.
  select * into child from public.student_enrollments
    where id=p_student and actor in (parent_id,login_id) for update;
  if not found then raise exception 'Huddle unavailable'; end if;
  if actor=child.parent_id then
    actor_role := 'Parent';
    select nullif(btrim(display_name),'') into actor_name from public.profiles where id=actor;
    actor_name := coalesce(actor_name,nullif(btrim(auth.jwt()->'user_metadata'->>'full_name'),''),
      nullif(btrim(auth.jwt()->'user_metadata'->>'name'),''),'Parent');
  else
    actor_role := 'Student';
    actor_name := child.student_name;
  end if;
  select value into feed from public.member_records where student_id=p_student and section='huddle_practice';
  feed := coalesce(feed,seed);
  select elem, ord::int-1 into post,idx from jsonb_array_elements(feed) with ordinality as items(elem,ord)
    where elem->>'id'=p_post;
  if p_action='post' then
    if p_post is null or p_post::uuid is null or coalesce(length(title),0) not between 3 and 120
      or coalesce(length(body),0) not between 5 and 1200 or coalesce(p_data->>'category','') not in ('general','weekly-challenge')
      then raise exception 'Invalid conversation'; end if;
    if post is not null then
      if post->>'author_id'=actor::text then return feed; end if;
      raise exception 'Conversation ID already in use';
    end if;
    if jsonb_array_length(feed)>=100 then raise exception 'Conversation limit reached'; end if;
    feed := jsonb_build_array(jsonb_build_object('id',p_post,'author_id',actor,'author',actor_name,'role',actor_role,
      'title',title,'body',body,'category',p_data->>'category','likes',0,'replies','[]'::jsonb)) || feed;
  else
    -- Keep interactions private to the selected student, even for shared coach posts.
    if post is null then
      select jsonb_build_object('id','coach-'||c.id,'author','Built For Life coaching team',
        'role','Coach','category',c.kind,'title',c.title,'body',c.body,'likes',0,'replies','[]'::jsonb)
        into post from public.coach_publications c
        where 'coach-'||c.id=p_post and c.kind in ('announcements','weekly-challenge');
      if post is not null then
        idx := jsonb_array_length(feed);
        feed := feed || jsonb_build_array(post);
      end if;
    end if;
    if post is null then raise exception 'Conversation unavailable'; end if;
    if p_action='reply' then
      if (p_data->>'id')::uuid is null or coalesce(length(body),0) not between 2 and 700 then raise exception 'Invalid reply'; end if;
      select item into reply from jsonb_array_elements(post->'replies') item where item->>'id'=p_data->>'id';
      if reply is not null then
        if reply->>'author_id'=actor::text then return feed; end if;
        raise exception 'Reply ID already in use';
      end if;
      reply := jsonb_build_object('id',p_data->>'id','author_id',actor,'author',actor_name,'role',actor_role,'text',body);
      post := jsonb_set(post,'{replies}',coalesce(post->'replies','[]'::jsonb) || jsonb_build_array(reply));
    elsif p_action='encourage' then
      if jsonb_typeof(p_data->'active') is distinct from 'boolean' then raise exception 'Invalid encouragement'; end if;
      reactors := coalesce(post->'reactors','[]'::jsonb);
      -- Retain anonymous historical totals; only new encouragements have a known actor.
      old_count := greatest(0,coalesce((post->>'likes')::int,0)-jsonb_array_length(reactors));
      reactors := reactors - actor::text;
      if (p_data->>'active')::boolean then reactors := reactors || jsonb_build_array(actor); end if;
      post := (post - 'liked') || jsonb_build_object('reactors',reactors,'likes',old_count+jsonb_array_length(reactors));
    else raise exception 'Unknown Huddle action'; end if;
    feed := jsonb_set(feed,array[idx::text],post);
  end if;
  insert into public.member_records(user_id,student_id,section,value,version)
    values(child.parent_id,p_student,'huddle_practice',feed,gen_random_uuid())
    on conflict (user_id,student_id,section) do update set value=excluded.value,version=excluded.version;
  return feed;
end $$;
