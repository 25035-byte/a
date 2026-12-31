-- Stories: 24-hour posts shown full screen, grouped by member, with view counts
alter table app.posts add column bg smallint check (bg between 0 and 5);
create table app.story_views (
  post_id bigint references app.posts(id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index story_views_user on app.story_views (user_id);
alter table app.story_views enable row level security;

create or replace function public.story_create(p jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); i bigint; b text := trim(coalesce(p->>'body',''));
begin
  if char_length(b) > 300 then raise exception 'too_long'; end if;
  if jsonb_array_length(coalesce(p->'images','[]')) > 1 then raise exception 'bad_input'; end if;
  if (select count(*) from app.posts where author_id=v and expires_at>now()) >= 20 then raise exception 'rate_limited'; end if;
  i := (public.create_post(jsonb_build_object('kind','story','body',b,'images',coalesce(p->'images','[]'),'anon',coalesce((p->>'anon')::boolean,false)))->>'id')::bigint;
  update app.posts set bg = least(5,greatest(0,coalesce((p->>'bg')::int,0))) where id=i;
  return i;
end $$;

-- Each anonymous story is its own entry: grouping two of them would reveal they share an author.
create or replace function public.stories_tray() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me();
begin
  return (with s as (
      select x.*, case when x.author_id=v then 'me' when x.is_anon then 'a'||x.id else x.author_id::text end k,
        exists(select 1 from app.story_views w where w.post_id=x.id and w.user_id=v) seen
      from (select * from app.posts where kind='story' and expires_at>now() and status='visible' order by id desc limit 300) x where app.can_see(x::app.posts,v)),
    g as (select k, max(id) last_id, bool_and(seen) all_seen, bool_or(author_id=v) mine, bool_or(is_anon and author_id<>v) anon, (array_agg(author_id))[1] a,
        jsonb_agg(jsonb_build_object('id',id,'body',body,'image',images->0,'bg',coalesce(bg,0),'anon',is_anon,'created_at',created_at,'seen',seen,'likes',case when author_id=v then likes end,
          'liked',exists(select 1 from app.post_likes l where l.post_id=s.id and l.user_id=v),
          'views',case when author_id=v then (select count(*) from app.story_views w where w.post_id=s.id) end) order by id) items
      from s group by k)
    select coalesce(jsonb_agg(jsonb_build_object('key',k,'mine',mine,'seen',all_seen,'author',case when anon then null else app.mini_id(a) end,
        'can_reply',not mine and not anon and app.can_dm(v,a),'items',items)
      order by mine desc, all_seen, (not anon and exists(select 1 from app.follows where follower=v and followee=a)) desc, last_id desc),'[]') from g);
end $$;

create or replace function public.story_seen(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts := app.seen_post(p_id,v);
begin
  if p.kind='story' and p.author_id<>v then insert into app.story_views(post_id,user_id) values (p_id,v) on conflict do nothing; end if;
end $$;

-- Names go to the author of a signed story only. Members who hide read receipts are counted, not named.
create or replace function public.story_viewers(p_id bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts;
begin
  select * into p from app.posts where id=p_id and author_id=v and kind='story'; if not found then raise exception 'not_found'; end if;
  return jsonb_build_object('total',(select count(*) from app.story_views where post_id=p_id),'people',case when p.is_anon then '[]'::jsonb else
    (select coalesce(jsonb_agg(app.mini(u)||jsonb_build_object('liked',exists(select 1 from app.post_likes l where l.post_id=p_id and l.user_id=u.id)) order by w.created_at desc),'[]')
      from (select * from app.story_views where post_id=p_id order by created_at desc limit 100) w join app.profiles u on u.id=w.user_id
      where u.status='active' and not coalesce((u.settings->>'hide_read')::boolean,false) and not app.blocked(u.id,v)) end);
end $$;

revoke all on function public.story_create(jsonb), public.stories_tray(), public.story_seen(bigint), public.story_viewers(bigint) from public, anon, authenticated;
grant execute on function public.story_create(jsonb), public.stories_tray(), public.story_seen(bigint), public.story_viewers(bigint) to authenticated;
