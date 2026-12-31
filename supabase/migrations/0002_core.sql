-- Helpers, accounts, social graph, notifications, realtime
create or replace function app.uid() returns uuid language sql stable set search_path='' as $$ select auth.uid() $$;

-- The signed-in, non-banned member. Also rejects tokens whose session was revoked.
create or replace function app.me() returns uuid language plpgsql stable security definer set search_path='' as $$
declare v uuid := auth.uid(); r record; sid text := auth.jwt()->>'session_id';
begin
  if v is null then raise exception 'auth_required'; end if;
  if sid is not null and not exists(select 1 from auth.sessions s where s.id = sid::uuid) then raise exception 'auth_required'; end if;
  select status, banned_until into r from app.profiles where id = v;
  if not found then raise exception 'auth_required'; end if;
  if r.banned_until > now() then raise exception 'banned'; end if;
  if r.status <> 'active' then raise exception 'deactivated'; end if;
  return v;
end $$;

create or replace function app.is_staff(v uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from app.profiles where id=v and role in ('moderator','admin') and (banned_until is null or banned_until < now()))
$$;
create or replace function app.staff(admin_only boolean default false) returns uuid language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); r text;
begin
  select role into r from app.profiles where id=v;
  if r='admin' or (r='moderator' and not admin_only) then return v; end if;
  raise exception 'forbidden';
end $$;

create or replace function app.hit(k text, max_hits int, secs int) returns void language plpgsql security definer set search_path='' as $$
declare n int;
begin
  insert into app.rate_limits as r (key) values (k)
  on conflict (key) do update set
    hits = case when r.started < now() - make_interval(secs => secs) then 1 else r.hits + 1 end,
    started = case when r.started < now() - make_interval(secs => secs) then now() else r.started end
  returning hits into n;
  if n > max_hits then raise exception 'rate_limited'; end if;
end $$;

-- One-way, daily-rotating fingerprint. Raw IP addresses are never stored.
create or replace function app.ip_hash() returns text language plpgsql stable security definer set search_path='' as $$
declare h jsonb := nullif(current_setting('request.headers', true),'')::jsonb; ip text; salt text;
begin
  ip := coalesce(h->>'cf-connecting-ip', split_part(coalesce(h->>'x-forwarded-for','local'),',',1));
  select value into salt from app.secrets where key='salt';
  return encode(extensions.digest(ip || current_date::text || coalesce(salt,''), 'sha256'),'hex');
end $$;

create or replace function app.blocked(a uuid, b uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from app.blocks where (blocker=a and blocked=b) or (blocker=b and blocked=a))
$$;
create or replace function app.flag(k text) returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select enabled from app.flags where key=k), false)
$$;

-- Returns true when the text should be flagged for review; raises when it must be refused.
create or replace function app.check_text(t text, public_text boolean default true) returns boolean language plpgsql stable security definer set search_path='' as $$
declare n text := ' ' || regexp_replace(app.norm(t), '[[:punct:]،؛؟]+', ' ', 'g') || ' ';
        digits text := regexp_replace(translate(t,'٠١٢٣٤٥٦٧٨٩','0123456789'), '[\s.\-()]', '', 'g');
begin
  if exists(select 1 from app.banned_words where action='block' and position(' '||app.norm(word)||' ' in regexp_replace(n,'\s+',' ','g')) > 0) then raise exception 'banned_word'; end if;
  if public_text then
    if digits ~ '(^|[^0-9])((\+|00)?222)?[234][0-9]{7}([^0-9]|$)' then raise exception 'phone_number'; end if;
    if (select count(*) from regexp_matches(t,'https?://','gi')) > 3 then raise exception 'too_many_links'; end if;
  end if;
  return exists(select 1 from app.banned_words where action='flag' and position(' '||app.norm(word)||' ' in regexp_replace(n,'\s+',' ','g')) > 0);
end $$;

create or replace function app.level(rep int) returns int language sql immutable set search_path='' as $$
  select case when rep<10 then 0 when rep<50 then 1 when rep<200 then 2 when rep<800 then 3 else 4 end
$$;

create or replace function app.mini(p app.profiles) returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',p.id,'username',p.username,'name',p.name,'avatar',p.avatar,'frame',p.frame,
    'level',app.level(p.reputation),'staff',p.role<>'user','premium',coalesce(p.premium_until>now(),false))
$$;
create or replace function app.mini_id(u uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select app.mini(p) from app.profiles p where p.id=u
$$;

create or replace function app.setting(u uuid, k text, d text) returns text language sql stable security definer set search_path='' as $$
  select coalesce((select settings->>k from app.profiles where id=u), d)
$$;

-- Realtime ------------------------------------------------------------------
create or replace function app.emit(topic text, event text, payload jsonb) returns void language plpgsql security definer set search_path='' as $$
begin
  perform realtime.send(payload, event, topic, true);
exception when others then null; -- a realtime hiccup must never lose a message
end $$;

create or replace function app.push(u uuid, type text, payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare url text; k text;
begin
  if not exists(select 1 from app.push_subs where user_id=u) then return; end if;
  if coalesce((select (settings->'push'->>type)::boolean from app.profiles where id=u), true) is false then return; end if;
  select value into url from app.secrets where key='worker_url';
  select value into k from app.secrets where key='worker_key';
  if url is null then return; end if;
  perform net.http_post(url := url, body := jsonb_build_object('task','push','user_id',u,'type',type,'payload',payload),
    headers := jsonb_build_object('content-type','application/json','x-worker-key',k));
exception when others then null;
end $$;

create or replace function app.notify(u uuid, t text, actor uuid, anon boolean default false, post bigint default null, comment bigint default null, grp bigint default null, extra jsonb default '{}')
returns void language plpgsql security definer set search_path='' as $$
declare a uuid := case when anon then null else actor end; nid bigint;
begin
  if u is null or u = actor then return; end if;
  if actor is not null and not anon and app.blocked(u, actor) then return; end if;
  if t <> 'admin' and coalesce((select (settings->'notif'->>t)::boolean from app.profiles where id=u), true) is false then return; end if;
  if t in ('like','follow','repost') and exists(
    select 1 from app.notifications where user_id=u and type=t and actor_id is not distinct from a and post_id is not distinct from post
      and comment_id is not distinct from comment and created_at > now() - interval '7 days') then return; end if;
  insert into app.notifications(user_id,type,actor_id,post_id,comment_id,group_id,data)
    values (u,t,a,post,comment,grp, extra || case when anon then '{"anon":true}'::jsonb else '{}'::jsonb end) returning id into nid;
  perform app.emit('user:'||u, 'notification', jsonb_build_object('id',nid,'type',t));
  perform app.push(u, t, jsonb_build_object('name',(select name from app.profiles where id=a),'post_id',post,'group_id',grp) || extra);
end $$;

create or replace function app.reward(u uuid, giver uuid, k text, pts int) returns void language plpgsql security definer set search_path='' as $$
begin
  if u = giver then return; end if;
  -- one reward per giver, per kind, per day, with a daily cap: brigading gains nothing
  if (select coalesce(sum(points),0) from app.reputation_events where user_id=u and day=current_date and points>0) >= 30 then return; end if;
  insert into app.reputation_events(user_id,giver_id,kind,points) values (u,giver,k,pts) on conflict do nothing;
  if found then update app.profiles set reputation = greatest(0, reputation+pts) where id=u; end if;
end $$;

-- @mentions. Anonymous texts mention without naming the author.
create or replace function app.notify_mentions(t text, actor uuid, anon boolean, post bigint, comment bigint) returns void language plpgsql security definer set search_path='' as $$
declare m uuid;
begin
  for m in select p.id from app.profiles p where p.username in (
      select lower(x[1]) from regexp_matches(t,'@([A-Za-z][A-Za-z0-9_]{2,19})','g') x limit 8) loop
    perform app.notify(m,'mention',actor,anon,post,comment);
  end loop;
end $$;

-- Account --------------------------------------------------------------------
create or replace function public.username_available(u text) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  if lower(u) !~ '^[a-z][a-z0-9_]{2,19}$' or lower(u) ~ '(majhoul|admin|moderat|support|official|staff|system)' then return false; end if;
  return not exists(select 1 from app.profiles where username=lower(u));
end $$;

create or replace function app.clean_name(n text) returns text language plpgsql stable set search_path='' as $$
declare v text := trim(regexp_replace(n,'\s+',' ','g'));
begin
  if char_length(v) not between 2 and 30 then raise exception 'bad_name'; end if;
  if app.norm(v) ~ '(مجهول|majhoul|اداره|الاداره|مشرف|admin|moderat|officiel|official|support)' then raise exception 'reserved_name'; end if;
  perform app.check_text(v, true);
  return v;
end $$;

create or replace function public.svc_register(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare minor boolean := (p->>'age')='13-17';
begin
  if not public.username_available(p->>'username') then raise exception 'username_taken'; end if;
  insert into app.profiles(id,username,name,avatar,lang,interests,is_minor,recovery_hash,settings)
  values (p_id, lower(p->>'username'), app.clean_name(p->>'name'), left(coalesce(p->>'avatar','v1-0-0-0-0-0'),40),
    case when p->>'lang'='fr' then 'fr' else 'ar' end,
    array(select left(x,20) from jsonb_array_elements_text(coalesce(p->'interests','[]')) x limit 10), minor, p->>'recovery_hash',
    case when minor then '{"dm":"following","inbox":false,"hide_online":true}'::jsonb else '{"dm":"everyone","inbox":true}'::jsonb end);
end $$;
create or replace function public.svc_limit(k text, max_hits int, secs int) returns void language sql security definer set search_path='' as $$ select app.hit(k,max_hits,secs) $$;
create or replace function public.svc_user(p_username text) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',id,'hash',recovery_hash,'username',username) from app.profiles where username=lower(p_username)
$$;
create or replace function public.svc_user_by_id(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',id,'username',username) from app.profiles where id=p_id
$$;
create or replace function public.svc_set_recovery(p_id uuid, h text) returns void language sql security definer set search_path='' as $$ update app.profiles set recovery_hash=h where id=p_id $$;
create or replace function public.svc_drop_sessions(p_id uuid, keep uuid default null) returns void language sql security definer set search_path='' as $$
  delete from auth.sessions where user_id=p_id and id is distinct from keep
$$;
create or replace function public.svc_secret(k text, v text default null) returns text language plpgsql security definer set search_path='' as $$
declare r text;
begin
  if v is not null then insert into app.secrets values (k,v) on conflict (key) do nothing; end if;
  select value into r from app.secrets where key=k; return r;
end $$;
create or replace function public.svc_push_subs(p_user uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('lang',(select lang from app.profiles where id=p_user),
    'subs',coalesce(jsonb_agg(jsonb_build_object('endpoint',endpoint,'keys',jsonb_build_object('p256dh',p256dh,'auth',auth))),'[]')) from app.push_subs where user_id=p_user
$$;
create or replace function public.svc_push_gone(p_endpoint text) returns void language sql security definer set search_path='' as $$ delete from app.push_subs where endpoint=p_endpoint $$;
create or replace function public.svc_trash() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(t),'[]') from (select id,bucket,path from app.trash_files order by id limit 200) t
$$;
create or replace function public.svc_trash_done(ids bigint[]) returns void language sql security definer set search_path='' as $$ delete from app.trash_files where id = any(ids) $$;

-- Called right after login: a deactivated account comes back when its owner signs in.
create or replace function public.reactivate() returns void language sql security definer set search_path='' as $$
  update app.profiles set status='active' where id=auth.uid() and status='deactivated'
$$;
create or replace function public.login_attempt(p_username text) returns void language sql security definer set search_path='' as $$
  select app.hit('login:'||lower(left(p_username,30)), 20, 600)
$$;

create or replace function public.me_get() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); p app.profiles;
begin
  select * into p from app.profiles where id=v;
  return app.mini(p) || jsonb_build_object('bio',p.bio,'cover',p.cover,'accent',p.accent,'lang',p.lang,'role',p.role,'interests',p.interests,
    'minor',p.is_minor,'settings',p.settings,'followers',p.followers,'following',p.following,'posts',p.posts,'created_at',p.created_at,
    'reputation',p.reputation,
    'flags',(select coalesce(jsonb_object_agg(key,enabled),'{}') from app.flags));
end $$;

create or replace function public.badges() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me();
begin
  return jsonb_build_object(
    'notifications',(select count(*) from (select 1 from app.notifications where user_id=v and read_at is null limit 100) x),
    'asks',(select count(*) from (select 1 from app.asks where user_id=v and answered_at is null and not flagged limit 100) x),
    'messages',(select count(*) from app.conv_members m join app.conversations c on c.id=m.conv_id
      where m.user_id=v and m.state='active' and not m.muted and not m.archived and c.last_id>m.read_id
      and exists(select 1 from app.messages x where x.conv_id=c.id and x.id>m.read_id and x.sender_id is distinct from v)),
    'requests',(select count(*) from app.conv_members where user_id=v and state='request'),
    'reports',case when app.is_staff(v) then (select count(*) from app.reports where status='open') else 0 end);
end $$;

create or replace function public.update_profile(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); prem boolean;
begin
  perform app.hit('profile:'||v, 30, 3600);
  select premium_until>now() into prem from app.profiles where id=v;
  if p ? 'bio' then
    if char_length(p->>'bio')>200 then raise exception 'too_long'; end if;
    perform app.check_text(p->>'bio');
  end if;
  if p->>'frame' in ('gold','woven','stars') and app.flag('premium') and not coalesce(prem,false) then raise exception 'premium_only'; end if;
  if p ? 'cover' and (p->>'cover') !~ '^(p-[0-9]{1,2}-[0-9]{1,2}|c/[0-9a-f-]{36}\.(webp|jpg))$' then raise exception 'bad_input'; end if;
  if p ? 'avatar' and (p->>'avatar') !~ '^v1(-[0-9]{1,2}){5}$' then raise exception 'bad_input'; end if;
  update app.profiles set
    name = case when p ? 'name' and p->>'name' is distinct from name then app.clean_name(p->>'name') else name end,
    bio = coalesce(p->>'bio', bio), avatar = coalesce(p->>'avatar', avatar),
    frame = coalesce(left(p->>'frame',12), frame), cover = coalesce(p->>'cover', cover),
    accent = coalesce(left(p->>'accent',12), accent),
    lang = case when p->>'lang' in ('ar','fr') then p->>'lang' else lang end,
    interests = case when p ? 'interests' then array(select left(x,20) from jsonb_array_elements_text(p->'interests') x limit 10) else interests end
  where id=v;
  return public.me_get();
end $$;

create or replace function public.update_settings(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); k text; allowed text[] := array['dm','follow','hide_online','hide_read','inbox','inbox_filter','suggest','notif','push'];
begin
  for k in select jsonb_object_keys(p) loop if not k = any(allowed) then raise exception 'bad_input'; end if; end loop;
  if pg_column_size(p) > 3000 then raise exception 'bad_input'; end if;
  if (select is_minor from app.profiles where id=v) and p->>'dm'='everyone' then raise exception 'minor_restricted'; end if;
  update app.profiles set settings = settings || p where id=v;
  return public.me_get();
end $$;

create or replace function public.heartbeat() returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  update app.profiles set last_seen_at=now() where id=v and last_seen_at < now() - interval '45 seconds';
end $$;

create or replace function app.seen(p app.profiles, viewer uuid) returns timestamptz language sql stable set search_path='' as $$
  select case when p.id=viewer or coalesce((p.settings->>'hide_online')::boolean,false) then null else p.last_seen_at end
$$;

create or replace function app.can_dm(sender uuid, target uuid) returns boolean language plpgsql stable security definer set search_path='' as $$
declare t app.profiles; s app.profiles; follows_back boolean;
begin
  select * into t from app.profiles where id=target; select * into s from app.profiles where id=sender;
  if t.id is null or t.status<>'active' or sender=target or app.blocked(sender,target) then return false; end if;
  follows_back := exists(select 1 from app.follows where follower=target and followee=sender);
  -- minors can only be written to by people they follow, whatever the settings say
  if t.is_minor and not follows_back then return false; end if;
  if s.is_minor and not t.is_minor and not follows_back then return false; end if;
  return case coalesce(t.settings->>'dm','everyone') when 'none' then false when 'following' then follows_back else true end;
end $$;

create or replace function public.get_profile(p_username text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := auth.uid(); p app.profiles;
begin
  select * into p from app.profiles where username=lower(p_username) and status='active';
  if not found or exists(select 1 from app.blocks where blocker=p.id and blocked=v) then raise exception 'not_found'; end if;
  return app.mini(p) || jsonb_build_object('bio',p.bio,'cover',p.cover,'accent',p.accent,'interests',p.interests,'created_at',p.created_at,
    'followers',p.followers,'following',p.following,'posts',p.posts,'last_seen',app.seen(p,v),
    'suspended',coalesce(p.banned_until>now(),false),
    'inbox',coalesce((p.settings->>'inbox')::boolean,false),
    'is_me',coalesce(p.id=v,false),
    'followed',exists(select 1 from app.follows where follower=v and followee=p.id),
    'follows_me',exists(select 1 from app.follows where follower=p.id and followee=v),
    'blocked',exists(select 1 from app.blocks where blocker=v and blocked=p.id),
    'can_follow',coalesce(p.settings->>'follow','everyone')='everyone',
    'can_dm',v is not null and app.can_dm(v,p.id));
end $$;

create or replace function public.follow(p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  if p_on then
    perform app.hit('follow:'||v, 100, 3600);
    if v=p_user or app.blocked(v,p_user) or app.setting(p_user,'follow','everyone')<>'everyone' then raise exception 'not_allowed'; end if;
    insert into app.follows(follower,followee) values (v,p_user) on conflict do nothing;
    if found then perform app.notify(p_user,'follow',v); end if;
  else delete from app.follows where follower=v and followee=p_user; end if;
end $$;
create or replace function public.remove_follower(p_user uuid) returns void language sql security definer set search_path='' as $$
  delete from app.follows where follower=p_user and followee=app.me()
$$;

create or replace function public.list_follows(p_username text, p_kind text, p_before timestamptz default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); u uuid;
begin
  select id into u from app.profiles where username=lower(p_username) and status='active';
  if u is null or app.blocked(u,v) then raise exception 'not_found'; end if;
  return (select coalesce(jsonb_agg(app.mini(p) || jsonb_build_object('bio',p.bio,'at',x.created_at,'followed',exists(select 1 from app.follows f where f.follower=v and f.followee=p.id)) order by x.created_at desc),'[]')
    from (select case when p_kind='followers' then follower else followee end id, created_at from app.follows
      where (case when p_kind='followers' then followee else follower end)=u and created_at < coalesce(p_before,'infinity') order by created_at desc limit 30) x
    join app.profiles p on p.id=x.id where p.status='active');
end $$;

create or replace function public.block(p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  if p_on then
    insert into app.blocks(blocker,blocked) values (v,p_user) on conflict do nothing;
    delete from app.follows where (follower=v and followee=p_user) or (follower=p_user and followee=v);
  else delete from app.blocks where blocker=v and blocked=p_user; end if;
end $$;
create or replace function public.list_blocks() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(app.mini(p) order by b.created_at desc),'[]') from app.blocks b join app.profiles p on p.id=b.blocked where b.blocker=app.me()
$$;

-- Notifications ---------------------------------------------------------------
create or replace function public.notifications_list(p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me();
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('id',n.id,'type',n.type,'actor',case when n.actor_id is null then null else app.mini_id(n.actor_id) end,
      'post_id',n.post_id,'comment_id',n.comment_id,'data',n.data,'read',n.read_at is not null,'created_at',n.created_at,
      'group',(select jsonb_build_object('slug',g.slug,'name',g.name,'name_fr',g.name_fr) from app.groups g where g.id=n.group_id),
      'excerpt',coalesce((select left(c.body,90) from app.comments c where c.id=n.comment_id and c.status='visible'),(select left(p.body,90) from app.posts p where p.id=n.post_id and p.status='visible'))) order by n.id desc),'[]')
    from (select * from app.notifications where user_id=v and id < coalesce(p_before, 9223372036854775807) order by id desc limit 25) n);
end $$;
create or replace function public.notifications_read() returns void language sql security definer set search_path='' as $$
  update app.notifications set read_at=now() where user_id=app.me() and read_at is null
$$;

create or replace function public.push_subscribe(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  if (p->>'endpoint') !~ '^https://([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|windows\.com|apple\.com)/' then raise exception 'bad_input'; end if;
  insert into app.push_subs(endpoint,user_id,p256dh,auth) values (p->>'endpoint',v,p->'keys'->>'p256dh',p->'keys'->>'auth')
  on conflict (endpoint) do update set user_id=v, p256dh=excluded.p256dh, auth=excluded.auth;
end $$;
create or replace function public.push_unsubscribe(p_endpoint text) returns void language sql security definer set search_path='' as $$
  delete from app.push_subs where endpoint=p_endpoint and user_id=app.me()
$$;
create or replace function public.push_public_key() returns text language sql stable security definer set search_path='' as $$ select value from app.secrets where key='vapid_public' $$;

-- Sessions, export, deactivation ------------------------------------------------
create or replace function public.sessions_list() returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'agent',s.user_agent,'created_at',s.created_at,'active_at',coalesce(s.refreshed_at::timestamptz,s.updated_at,s.created_at),
    'current',s.id::text=auth.jwt()->>'session_id') order by s.created_at desc),'[]') from auth.sessions s where s.user_id=app.me()
$$;
create or replace function public.session_revoke(p_id uuid) returns void language sql security definer set search_path='' as $$
  delete from auth.sessions where id=p_id and user_id=app.me()
$$;
create or replace function public.deactivate() returns void language sql security definer set search_path='' as $$
  update app.profiles set status='deactivated' where id=app.me()
$$;
create or replace function public.export_data() returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  perform app.hit('export:'||v, 5, 86400);
  return jsonb_build_object('exported_at',now(),
    'profile',(select to_jsonb(p) - 'recovery_hash' - 'norm' from app.profiles p where id=v),
    'posts',(select coalesce(jsonb_agg(to_jsonb(x)-'norm'-'author_id'),'[]') from app.posts x where author_id=v),
    'comments',(select coalesce(jsonb_agg(to_jsonb(x)-'author_id'),'[]') from app.comments x where author_id=v),
    'messages',(select coalesce(jsonb_agg(jsonb_build_object('conversation',conv_id,'kind',kind,'body',body,'created_at',created_at)),'[]') from app.messages where sender_id=v and deleted_at is null),
    'following',(select coalesce(jsonb_agg(p.username),'[]') from app.follows f join app.profiles p on p.id=f.followee where f.follower=v),
    'groups',(select coalesce(jsonb_agg(g.name),'[]') from app.group_members m join app.groups g on g.id=m.group_id where m.user_id=v),
    'questions_received',(select coalesce(jsonb_agg(jsonb_build_object('body',body,'created_at',created_at)),'[]') from app.asks where user_id=v));
end $$;
