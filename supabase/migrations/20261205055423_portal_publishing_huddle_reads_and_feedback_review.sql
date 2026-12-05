create table public.coach_publications (
  id uuid primary key,
  kind text not null check (kind in ('note','announcements','weekly-challenge')),
  title text not null check (length(btrim(title)) between 1 and 120),
  body text not null check (length(btrim(body)) between 1 and 1200),
  published_by uuid default auth.uid() references auth.users on delete set null,
  published_at timestamptz not null default clock_timestamp()
);
create index coach_publications_latest on public.coach_publications(kind,published_at desc,id desc);
alter table public.coach_publications enable row level security;
revoke all on public.coach_publications from public,anon,authenticated;
grant select,insert(id,kind,title,body) on public.coach_publications to authenticated;
create policy member_reads_coach_content on public.coach_publications for select to authenticated using (true);
create policy admin_publishes on public.coach_publications for insert to authenticated with check (
 exists(select from public.user_roles where user_id=(select auth.uid()) and role='administrator')
);

create view public.current_coach_publications with (security_invoker=true) as
select distinct on (kind) id,kind,title,body,published_at from public.coach_publications
order by kind,published_at desc,id desc;
revoke all on public.current_coach_publications from public,anon,authenticated;
grant select on public.current_coach_publications to authenticated;

create table public.huddle_reads (
  viewer uuid not null default auth.uid() references auth.users on delete cascade,
  student_id uuid not null references public.student_enrollments on delete cascade,
  token text not null check(length(token)<=120),
  primary key(viewer,student_id)
);
alter table public.huddle_reads enable row level security;
revoke all on public.huddle_reads from public,anon,authenticated;
grant select, insert(student_id,token), update(token) on public.huddle_reads to authenticated;
create policy own_huddle_reads on public.huddle_reads to authenticated
using(viewer=(select auth.uid()) and student_id in (select id from public.student_enrollments))
with check(viewer=(select auth.uid()) and student_id in (select id from public.student_enrollments));

create view public.huddle_activity with (security_invoker=true) as
select e.id as student_id, v.token, r.token is distinct from v.token as unread
from public.student_enrollments e
left join public.member_records m on m.student_id=e.id and m.section='huddle_practice'
left join public.huddle_reads r on r.student_id=e.id and r.viewer=(select auth.uid())
cross join lateral (select concat_ws(':',coalesce(m.version::text,'welcome'),
 (select id from public.current_coach_publications where kind='announcements'),
 (select id from public.current_coach_publications where kind='weekly-challenge')) as token) v;
revoke all on public.huddle_activity from public,anon,authenticated;
grant select on public.huddle_activity to authenticated;

alter table public.member_feedback add column reviewed boolean not null default false;
grant update(reviewed) on public.member_feedback to authenticated;
create policy admin_reviews_feedback on public.member_feedback for update to authenticated
using(exists(select from public.user_roles where user_id=(select auth.uid()) and role='administrator'))
with check(exists(select from public.user_roles where user_id=(select auth.uid()) and role='administrator'));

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
