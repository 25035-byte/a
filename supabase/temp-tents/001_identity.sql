-- ONLY for the dedicated temporary tents project (not original Majhoul).
-- No credentials, messages, phone numbers, or account recovery data are copied.
begin;
create schema app;
revoke all on schema app from public,anon,authenticated;
create table app.profiles(id uuid primary key, is_minor boolean not null default false, mini jsonb not null, updated_at timestamptz not null default now());
create table app.blocks(blocker uuid not null references app.profiles(id) on delete cascade,blocked uuid not null,primary key(blocker,blocked));
create index blocks_reverse on app.blocks(blocked,blocker);
create table app.rate_limits(key text primary key,started timestamptz not null default now(),hits int not null default 1);
alter table app.profiles enable row level security;
alter table app.blocks enable row level security;
alter table app.rate_limits enable row level security;
revoke all on all tables in schema app from public,anon,authenticated;
create function app.me() returns uuid language plpgsql stable security definer set search_path='' as $$
declare v uuid:=nullif(current_setting('mj.bridge_actor',true),'')::uuid;
begin if v is null or not exists(select 1 from app.profiles where id=v and not is_minor) then raise exception 'auth_required'; end if;return v;end $$;
create function app.blocked(a uuid,b uuid) returns boolean language sql stable security definer set search_path='' as $$
select exists(select 1 from app.blocks where (blocker=a and blocked=b) or (blocker=b and blocked=a)) $$;
create function app.mini_id(u uuid) returns jsonb language sql stable security definer set search_path='' as $$
select mini from app.profiles where id=u $$;
create function app.is_staff(v uuid) returns boolean language sql stable security definer set search_path='' as $$
select coalesce((select (mini->>'staff')::boolean from app.profiles where id=v),false) $$;
create function app.hit(k text,max_hits int,secs int) returns void language plpgsql security definer set search_path='' as $$
declare n int;
begin
insert into app.rate_limits as r(key) values(k) on conflict(key) do update set hits=case when r.started<now()-make_interval(secs=>secs) then 1 else r.hits+1 end,started=case when r.started<now()-make_interval(secs=>secs) then now() else r.started end returning hits into n;
if n>max_hits then raise exception 'rate_limited';end if;
end $$;
create function app.check_text(t text,public_text boolean default true) returns boolean language plpgsql stable security definer set search_path='' as $$
declare digits text:=regexp_replace(translate(coalesce(t,''),'٠١٢٣٤٥٦٧٨٩','0123456789'),'[\s.\-()]','','g');
begin
if t is null or char_length(t)>300 or char_length(trim(t))<1 then raise exception 'bad_input';end if;
if public_text and digits ~ '(^|[^0-9])((\+|00)?222)?[234][0-9]{7}([^0-9]|$)' then raise exception 'phone_number';end if;
if (select count(*) from regexp_matches(t,'https?://','gi'))>1 then raise exception 'too_many_links';end if;
return false;
end $$;
revoke all on all functions in schema app from public,anon,authenticated;
commit;
