-- مجهول | Majhoul — schema
-- Every table lives in "app", a schema PostgREST does not expose. Clients only reach
-- the SECURITY DEFINER functions in "public", so an anonymous post's author can never
-- be selected through the public API.
create schema if not exists app;
revoke all on schema app from public;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- Arabic-aware normalisation, used for search and for the banned-word filter.
create or replace function app.norm(t text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select trim(regexp_replace(
    translate(
      regexp_replace(lower(coalesce(t,'')), '[\u0640\u064B-\u065F\u0670\u200B-\u200F]', '', 'g'),
      'أإآٱىةؤئéèêëàâäîïôöûùüç', 'اااايهويeeeeaaaiioouuuc'),
    '\s+', ' ', 'g'))
$$;

create table app.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z][a-z0-9_]{2,19}$'),
  name text not null check (char_length(name) between 2 and 30),
  avatar text not null default 'v1-0-0-0-0-0',
  frame text not null default 'none',
  cover text not null default 'p-0-0',
  accent text not null default 'nila',
  bio text not null default '' check (char_length(bio) <= 200),
  lang text not null default 'ar' check (lang in ('ar','fr')),
  role text not null default 'user' check (role in ('user','moderator','admin')),
  interests text[] not null default '{}',
  is_minor boolean not null default false,
  status text not null default 'active' check (status in ('active','deactivated')),
  banned_until timestamptz,
  ban_reason text,
  premium_until timestamptz,
  reputation int not null default 0,
  followers int not null default 0,
  following int not null default 0,
  posts int not null default 0,
  settings jsonb not null default '{}',
  recovery_hash text,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  norm text generated always as (app.norm(username || ' ' || name)) stored
);
create index profiles_norm on app.profiles using gin (norm extensions.gin_trgm_ops);
create index profiles_seen on app.profiles (last_seen_at desc);
create index profiles_created on app.profiles (created_at desc);

create table app.follows (
  follower uuid references app.profiles(id) on delete cascade,
  followee uuid references app.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower, followee), check (follower <> followee)
);
create index follows_followee on app.follows (followee, created_at desc);

create table app.blocks (
  blocker uuid references app.profiles(id) on delete cascade,
  blocked uuid references app.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked), check (blocker <> blocked)
);
create index blocks_blocked on app.blocks (blocked);

create table app.groups (
  id bigint generated always as identity primary key,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,39}$'),
  name text not null check (char_length(name) between 3 and 40),
  name_fr text,
  description text not null default '' check (char_length(description) <= 400),
  description_fr text,
  rules text not null default '' check (char_length(rules) <= 1500),
  rules_fr text,
  icon text not null default 'users',
  hue int not null default 0,
  cover text not null default 'p-0-0',
  category text not null default 'society',
  is_private boolean not null default false,
  official boolean not null default false,
  owner_id uuid references app.profiles(id) on delete set null,
  invite_code text not null unique default encode(extensions.gen_random_bytes(8),'hex'),
  members int not null default 0,
  posts int not null default 0,
  status text not null default 'visible' check (status in ('visible','removed')),
  created_at timestamptz not null default now(),
  norm text generated always as (app.norm(name || ' ' || coalesce(name_fr,'') || ' ' || description)) stored
);
create index groups_norm on app.groups using gin (norm extensions.gin_trgm_ops);
create index groups_owner on app.groups (owner_id);

create table app.group_members (
  group_id bigint references app.groups(id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','moderator','member')),
  state text not null default 'active' check (state in ('active','pending','banned')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user on app.group_members (user_id, state);

create table app.questions (
  id bigint generated always as identity primary key,
  ar text not null, fr text not null,
  day date unique,
  created_at timestamptz not null default now()
);

create table app.asks (
  id bigint generated always as identity primary key,
  user_id uuid not null references app.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 2 and 400),
  sender_id uuid references app.profiles(id) on delete set null,
  sender_hash text,
  flagged boolean not null default false,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
create index asks_user on app.asks (user_id, id desc);
create index asks_sender on app.asks (sender_id);

create table app.posts (
  id bigint generated always as identity primary key,
  author_id uuid not null references app.profiles(id) on delete cascade,
  is_anon boolean not null default false,
  kind text not null default 'post' check (kind in ('post','confession','story','question','ask')),
  body text not null default '' check (char_length(body) <= 1500),
  images jsonb not null default '[]',
  tags text[] not null default '{}',
  group_id bigint references app.groups(id) on delete cascade,
  question_id bigint references app.questions(id) on delete set null,
  ask_id bigint references app.asks(id) on delete set null,
  ask_body text,
  comment_policy text not null default 'everyone' check (comment_policy in ('everyone','followers','none')),
  expires_at timestamptz,
  pinned_at timestamptz,
  likes int not null default 0,
  comments int not null default 0,
  reposts int not null default 0,
  status text not null default 'visible' check (status in ('visible','removed')),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  norm text generated always as (app.norm(body)) stored
);
create index posts_author on app.posts (author_id, id desc);
create index posts_group on app.posts (group_id, id desc) where group_id is not null;
create index posts_question on app.posts (question_id, id desc) where question_id is not null;
create index posts_ask on app.posts (ask_id) where ask_id is not null;
create index posts_tags on app.posts using gin (tags);
create index posts_norm on app.posts using gin (norm extensions.gin_trgm_ops);
create index posts_created on app.posts (created_at desc);
create index posts_kind on app.posts (kind, id desc);
create index posts_expires on app.posts (expires_at) where expires_at is not null;

create table app.polls (
  post_id bigint primary key references app.posts(id) on delete cascade,
  options text[] not null check (array_length(options,1) between 2 and 5),
  ends_at timestamptz not null
);
create table app.poll_votes (
  post_id bigint references app.polls(post_id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  option int not null,
  primary key (post_id, user_id)
);
create index poll_votes_user on app.poll_votes (user_id);

create table app.post_likes (
  post_id bigint references app.posts(id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  created_at timestamptz not null default now(), primary key (post_id, user_id)
);
create index post_likes_user on app.post_likes (user_id);
create table app.reposts (
  post_id bigint references app.posts(id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  created_at timestamptz not null default now(), primary key (post_id, user_id)
);
create index reposts_user on app.reposts (user_id, created_at desc);
create table app.saves (
  post_id bigint references app.posts(id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  created_at timestamptz not null default now(), primary key (post_id, user_id)
);
create index saves_user on app.saves (user_id, created_at desc);

create table app.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references app.posts(id) on delete cascade,
  parent_id bigint references app.comments(id) on delete cascade,
  author_id uuid not null references app.profiles(id) on delete cascade,
  is_anon boolean not null default false,
  body text not null check (char_length(body) <= 800),
  likes int not null default 0,
  replies int not null default 0,
  helpful boolean not null default false,
  status text not null default 'visible' check (status in ('visible','deleted','removed')),
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index comments_post on app.comments (post_id, parent_id, id);
create index comments_parent on app.comments (parent_id);
create index comments_author on app.comments (author_id, id desc);
create table app.comment_likes (
  comment_id bigint references app.comments(id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  primary key (comment_id, user_id)
);
create index comment_likes_user on app.comment_likes (user_id);

create table app.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('dm','group','community')),
  title text check (char_length(title) <= 40),
  hue int not null default 0,
  group_id bigint unique references app.groups(id) on delete cascade,
  dm_key text unique,
  created_by uuid references app.profiles(id) on delete set null,
  last_id bigint not null default 0,
  last_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index conversations_creator on app.conversations (created_by);
create table app.conv_members (
  conv_id uuid references app.conversations(id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  state text not null default 'active' check (state in ('active','request','declined','left')),
  pinned_at timestamptz,
  muted boolean not null default false,
  archived boolean not null default false,
  read_id bigint not null default 0,
  delivered_id bigint not null default 0,
  cleared_id bigint not null default 0,
  joined_at timestamptz not null default now(),
  primary key (conv_id, user_id)
);
create index conv_members_user on app.conv_members (user_id, state);
create table app.messages (
  id bigint generated always as identity primary key,
  conv_id uuid not null references app.conversations(id) on delete cascade,
  sender_id uuid references app.profiles(id) on delete set null,
  kind text not null default 'text' check (kind in ('text','image','voice')),
  body text not null default '' check (char_length(body) <= 2000),
  media jsonb,
  reply_to bigint references app.messages(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index messages_conv on app.messages (conv_id, id desc);
create index messages_sender on app.messages (sender_id);
create index messages_reply on app.messages (reply_to) where reply_to is not null;
create table app.message_reactions (
  message_id bigint references app.messages(id) on delete cascade,
  user_id uuid references app.profiles(id) on delete cascade,
  emoji text not null check (char_length(emoji) <= 8),
  primary key (message_id, user_id)
);
create index message_reactions_user on app.message_reactions (user_id);

create table app.notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references app.profiles(id) on delete cascade,
  type text not null,
  actor_id uuid references app.profiles(id) on delete cascade,
  post_id bigint references app.posts(id) on delete cascade,
  comment_id bigint references app.comments(id) on delete cascade,
  group_id bigint references app.groups(id) on delete cascade,
  data jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on app.notifications (user_id, id desc);
create index notifications_unread on app.notifications (user_id) where read_at is null;
create index notifications_actor on app.notifications (actor_id);
create index notifications_post on app.notifications (post_id);
create index notifications_comment on app.notifications (comment_id);
create index notifications_group on app.notifications (group_id);

create table app.push_subs (
  endpoint text primary key,
  user_id uuid not null references app.profiles(id) on delete cascade,
  p256dh text not null, auth text not null,
  created_at timestamptz not null default now()
);
create index push_subs_user on app.push_subs (user_id);

create table app.reports (
  id bigint generated always as identity primary key,
  reporter_id uuid references app.profiles(id) on delete set null,
  target_type text not null check (target_type in ('post','comment','user','message','group','ask')),
  target_id text not null,
  reason text not null,
  details text not null default '' check (char_length(details) <= 500),
  snapshot jsonb not null default '{}',
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  handled_by uuid references app.profiles(id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_status on app.reports (status, id desc);
create index reports_handler on app.reports (handled_by);

create table app.banned_words (
  word text primary key,
  action text not null default 'block' check (action in ('block','flag')),
  created_at timestamptz not null default now()
);
create table app.flags (key text primary key, enabled boolean not null default false);
create table app.ads (
  id bigint generated always as identity primary key,
  title text not null, body text not null default '', url text,
  post_id bigint references app.posts(id) on delete cascade,
  active boolean not null default true,
  starts_at timestamptz not null default now(), ends_at timestamptz,
  impressions int not null default 0, clicks int not null default 0,
  created_at timestamptz not null default now(),
  check (url is null or url ~ '^https://')
);
create index ads_post on app.ads (post_id);
create table app.audit_log (
  id bigint generated always as identity primary key,
  admin_id uuid references app.profiles(id) on delete set null,
  action text not null, target_type text, target_id text,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_admin on app.audit_log (admin_id);
create table app.reputation_events (
  user_id uuid references app.profiles(id) on delete cascade,
  giver_id uuid references app.profiles(id) on delete cascade,
  kind text not null, day date not null default current_date, points int not null,
  primary key (user_id, giver_id, kind, day)
);
create index reputation_giver on app.reputation_events (giver_id);
create table app.rate_limits (
  key text primary key, started timestamptz not null default now(), hits int not null default 1
);
create table app.secrets (key text primary key, value text not null);
create table app.trash_files (
  id bigint generated always as identity primary key,
  bucket text not null, path text not null, created_at timestamptz not null default now()
);

-- Deny-all RLS on top of the unexposed schema (defence in depth).
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname='app' loop
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;

-- Counters
create or replace function app.tg_count() returns trigger language plpgsql security definer set search_path = '' as $$
-- args: target table, counter column, target key column, fk column, key type
declare k text; d int := case when tg_op='INSERT' then 1 else -1 end;
begin
  k := case when tg_op='INSERT' then to_jsonb(new)->>tg_argv[3] else to_jsonb(old)->>tg_argv[3] end;
  if k is not null then
    execute format('update app.%I set %I = greatest(0, %I + $1) where %I = $2::%s',
      tg_argv[0], tg_argv[1], tg_argv[1], tg_argv[2], tg_argv[4]) using d, k;
  end if;
  return null;
end $$;

create trigger count_posts_likes after insert or delete on app.post_likes for each row execute function app.tg_count('posts','likes','id','post_id','bigint');
create trigger count_posts_reposts after insert or delete on app.reposts for each row execute function app.tg_count('posts','reposts','id','post_id','bigint');
create trigger count_posts_comments after insert or delete on app.comments for each row execute function app.tg_count('posts','comments','id','post_id','bigint');
create trigger count_comments_likes after insert or delete on app.comment_likes for each row execute function app.tg_count('comments','likes','id','comment_id','bigint');
create trigger count_profiles_followers after insert or delete on app.follows for each row execute function app.tg_count('profiles','followers','id','followee','uuid');
create trigger count_profiles_following after insert or delete on app.follows for each row execute function app.tg_count('profiles','following','id','follower','uuid');
create trigger count_replies_ins after insert on app.comments for each row when (new.parent_id is not null) execute function app.tg_count('comments','replies','id','parent_id','bigint');
create trigger count_replies_del after delete on app.comments for each row when (old.parent_id is not null) execute function app.tg_count('comments','replies','id','parent_id','bigint');
-- Anonymous and temporary posts never move the public post counter: that would reveal them.
create trigger count_posts_ins after insert on app.posts for each row when (not new.is_anon and new.expires_at is null) execute function app.tg_count('profiles','posts','id','author_id','uuid');
create trigger count_posts_del after delete on app.posts for each row when (not old.is_anon and old.expires_at is null) execute function app.tg_count('profiles','posts','id','author_id','uuid');
create trigger count_gposts_ins after insert on app.posts for each row when (new.group_id is not null) execute function app.tg_count('groups','posts','id','group_id','bigint');
create trigger count_gposts_del after delete on app.posts for each row when (old.group_id is not null) execute function app.tg_count('groups','posts','id','group_id','bigint');

create or replace function app.tg_group_members() returns trigger language plpgsql security definer set search_path = '' as $$
declare d int := 0; g bigint;
begin
  if tg_op <> 'INSERT' and old.state='active' then d := d-1; end if;
  if tg_op <> 'DELETE' and new.state='active' then d := d+1; end if;
  g := case when tg_op='DELETE' then old.group_id else new.group_id end;
  if d <> 0 then update app.groups set members = greatest(0, members + d) where id = g; end if;
  return null;
end $$;
create trigger count_members after insert or update or delete on app.group_members for each row execute function app.tg_group_members();

-- Deleted posts and messages queue their files for removal from storage.
create or replace function app.tg_trash() returns trigger language plpgsql security definer set search_path = '' as $$
declare i jsonb;
begin
  if tg_table_name = 'posts' then
    if tg_op='DELETE' or (new.status='removed' and old.status<>'removed') then
      for i in select * from jsonb_array_elements(old.images) loop
        insert into app.trash_files(bucket,path) values ('media', i->>'path');
      end loop;
    end if;
  elsif old.media ? 'path' and (tg_op='DELETE' or (new.deleted_at is not null and old.deleted_at is null)) then
    insert into app.trash_files(bucket,path) values ('chat', old.media->>'path');
  end if;
  return null;
end $$;
create trigger trash_posts after update or delete on app.posts for each row execute function app.tg_trash();
create trigger trash_messages after update or delete on app.messages for each row execute function app.tg_trash();
