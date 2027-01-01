-- Additive, independent of existing posts, accounts and conversations.
-- Adult-only rooms, four simultaneous seats. Audio is never stored.
begin;
create table app.tents (
  id uuid primary key default gen_random_uuid(), owner uuid not null references app.profiles(id) on delete cascade,
  title text not null check(char_length(title) between 3 and 48), theme int not null default 0 check(theme between 0 and 3),
  kind text not null default 'voice' check(kind in ('voice','ludo')),
  created_at timestamptz not null default now(), closed boolean not null default false,
  game jsonb
);
create index tents_created on app.tents(created_at);
create table app.tent_seats (
  room uuid references app.tents(id) on delete cascade, member uuid references app.profiles(id) on delete cascade,
  slot int not null check(slot between 0 and 3), seen timestamptz not null default now(), muted boolean not null default true,
  primary key(room,member), unique(room,slot)
);
create table app.tent_bans (room uuid references app.tents(id) on delete cascade, member uuid references app.profiles(id) on delete cascade, primary key(room,member));
create table app.tent_signals (
  id bigint generated always as identity primary key, room uuid not null references app.tents(id) on delete cascade,
  sender uuid not null references app.profiles(id) on delete cascade, recipient uuid not null references app.profiles(id) on delete cascade,
  payload jsonb not null, created_at timestamptz not null default now()
);
create index tent_signals_recipient on app.tent_signals(room,recipient,id);
create table app.tent_messages (
  id bigint generated always as identity primary key, room uuid references app.tents(id) on delete cascade,
  sender uuid references app.profiles(id) on delete cascade, body text not null check(char_length(body) between 1 and 300), created_at timestamptz not null default now()
);
create index tent_messages_room on app.tent_messages(room,id desc);
alter table app.tents enable row level security;
alter table app.tent_seats enable row level security;
alter table app.tent_bans enable row level security;
alter table app.tent_signals enable row level security;
alter table app.tent_messages enable row level security;
revoke all on app.tents,app.tent_seats,app.tent_bans,app.tent_signals,app.tent_messages from public,anon,authenticated;

create function app.tent_user() returns uuid language plpgsql stable security definer set search_path='' as $$
declare v uuid:=app.me();
begin
  if not exists(select 1 from app.profiles where id=v and not is_minor) then raise exception 'minor_restricted'; end if;
  return v;
end $$;
create function app.tent_allowed(r uuid,v uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from app.tents t where t.id=r and not t.closed and t.created_at>now()-interval '6 hours'
 and not app.blocked(t.owner,v) and not exists(select 1 from app.tent_bans b where b.room=r and b.member=v)
 and not exists(select 1 from app.tent_seats s where s.room=r and s.seen>now()-interval '45 seconds' and app.blocked(s.member,v)))
$$;
create function app.tent_inside(r uuid,v uuid) returns boolean language sql stable security definer set search_path='' as $$
 select app.tent_allowed(r,v) and exists(select 1 from app.tent_seats where room=r and member=v and seen>now()-interval '45 seconds')
$$;
create function public.tents_list(p_q text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.people desc,x.created_at desc),'[]'::jsonb) from
 (select t.id,t.title,t.theme,t.kind,t.owner,t.created_at,count(s.member)::int people,
  coalesce(jsonb_agg(app.mini_id(s.member) order by s.slot) filter(where s.member is not null),'[]'::jsonb) members
  from app.tents t left join app.tent_seats s on s.room=t.id and s.seen>now()-interval '45 seconds'
  where app.tent_allowed(t.id,v) and (t.title ilike '%'||left(coalesce(p_q,''),48)||'%' or t.id::text=left(p_q,36))
  group by t.id having count(s.member)>0 order by count(s.member) desc,t.created_at desc limit 40) x);
end $$;
create function public.tent_create(p_title text,p_theme int,p_kind text default 'voice') returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); r uuid;
begin
 perform app.hit('tent_create:'||v,5,3600);
 -- Remove only expired data belonging to the new rooms feature, in bounded batches.
 delete from app.tents where id in (select id from app.tents where created_at<now()-interval '24 hours' order by created_at limit 50);
 perform app.check_text(p_title);
 if p_kind is null or p_theme is null or p_kind not in ('voice','ludo') or p_theme not between 0 and 3 then raise exception 'bad_input'; end if;
 insert into app.tents(owner,title,theme,kind) values(v,trim(p_title),p_theme,p_kind) returning id into r;
 insert into app.tent_seats(room,member,slot) values(r,v,0);
 return r;
end $$;
create function public.tent_join(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); n int; t app.tents;
begin
 perform app.hit('tent_join:'||v,15,60);
 select * into t from app.tents where id=p_room for update;
 if not found or not app.tent_allowed(p_room,v) then raise exception 'not_allowed'; end if;
 if t.kind='ludo' and t.game is not null and not exists(select 1 from app.tent_seats where room=p_room and member=v) then raise exception 'game_started'; end if;
 delete from app.tent_seats where room=p_room and seen<=now()-interval '45 seconds' and t.game is null;
 if exists(select 1 from app.tent_seats where room=p_room and member=v) then update app.tent_seats set seen=now() where room=p_room and member=v;return; end if;
 select i into n from generate_series(0,3) i where not exists(select 1 from app.tent_seats where room=p_room and slot=i) order by i limit 1;
 if n is null then raise exception 'room_full'; end if;
 insert into app.tent_seats(room,member,slot) values(p_room,v,n);
end $$;
create function public.tent_snapshot(p_room uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if not app.tent_inside(p_room,v) then raise exception 'not_allowed';end if;
 update app.tent_seats set seen=now() where room=p_room and member=v;
 return (select jsonb_build_object('id',t.id,'title',t.title,'owner',t.owner,'theme',t.theme,'kind',t.kind,'game',t.game,
 'members',(select coalesce(jsonb_agg(app.mini_id(s.member)||jsonb_build_object('slot',s.slot,'muted',s.muted,'online',s.seen>now()-interval '45 seconds') order by s.slot),'[]') from app.tent_seats s where s.room=t.id and (t.game is not null or s.seen>now()-interval '45 seconds')),
 'messages',(select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]') from (select id,app.mini_id(sender) as sender,body,created_at from app.tent_messages where room=t.id and not app.blocked(v,sender) order by id desc limit 30)m))
 from app.tents t where t.id=p_room);
end $$;
create function public.tent_leave(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 update app.tents set closed=true where id=p_room and owner=v;
 if exists(select 1 from app.tents where id=p_room and game is not null) then update app.tent_seats set seen=now()-interval '1 minute',muted=true where room=p_room and member=v;
 else delete from app.tent_seats where room=p_room and member=v; end if;
end $$;
create function public.tent_kick(p_room uuid,p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if v=p_user or not exists(select 1 from app.tents where id=p_room and (owner=v or app.is_staff(v))) then raise exception 'forbidden';end if;
 insert into app.tent_bans values(p_room,p_user) on conflict do nothing;
 if exists(select 1 from app.tents where id=p_room and game is not null) then update app.tents set closed=true where id=p_room;else delete from app.tent_seats where room=p_room and member=p_user;end if;
end $$;
create function public.tent_mute(p_room uuid,p_muted boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if not app.tent_inside(p_room,v) then raise exception 'not_allowed';end if;
 update app.tent_seats set muted=p_muted where room=p_room and member=v;
end $$;
create function public.tent_message(p_room uuid,p_body text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if not app.tent_inside(p_room,v) then raise exception 'not_allowed';end if;
 perform app.hit('tent_msg:'||v,20,60);perform app.check_text(p_body);
 insert into app.tent_messages(room,sender,body) values(p_room,v,trim(p_body));
end $$;
-- Signaling is authenticated, targeted, short-lived, and rate-limited. No public broadcasts.
create function public.tent_signal(p_room uuid,p_to uuid,p_payload jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if p_to=v or not app.tent_inside(p_room,v) or not app.tent_inside(p_room,p_to) or app.blocked(v,p_to) then raise exception 'not_allowed';end if;
 if p_payload->>'type' is null or p_payload->>'type' not in ('offer','answer','ice') or octet_length(p_payload::text)>20000 then raise exception 'bad_input';end if;
 perform app.hit('tent_sig:'||v,100,60);
 delete from app.tent_signals where room=p_room and created_at<now()-interval '2 minutes';
 insert into app.tent_signals(room,sender,recipient,payload) values(p_room,v,p_to,p_payload);
end $$;
create function public.tent_signals(p_room uuid,p_after bigint default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if not app.tent_inside(p_room,v) then raise exception 'not_allowed';end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.id),'[]') from (select id,sender,payload from app.tent_signals where room=p_room and recipient=v and id>p_after and created_at>now()-interval '2 minutes' and app.tent_inside(p_room,sender) order by id limit 100)x);
end $$;
-- Online Ludo: state is changed only under the room row lock. The server rolls the die.
create function public.tent_start(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); n int; t app.tents; slots int[];
begin
 select * into t from app.tents where id=p_room for update;
 if not found or t.owner<>v or t.kind<>'ludo' or t.game is not null or not app.tent_inside(p_room,v) then raise exception 'forbidden';end if;
 delete from app.tent_seats where room=p_room and seen<=now()-interval '45 seconds';
 select count(*),array_agg(slot order by slot) into n,slots from app.tent_seats where room=p_room;
 if n<2 then raise exception 'need_players';end if;
 -- Compact seats to match the engine, safely avoiding unique collisions.
 for i in 1..n loop update app.tent_seats set slot=i-1 where room=p_room and slot=slots[i];end loop;
 update app.tents set game=jsonb_build_object('players',n,'turn',0,'dice',null,'lastDie',null,'pieces',(select jsonb_agg('[-1,-1,-1,-1]'::jsonb) from generate_series(1,n)),'winner',null,'rolls',0,'version',0) where id=p_room;
end $$;
create function public.tent_play(p_room uuid,p_action text,p_piece int,p_version int) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); g jsonb;t app.tents; turn int;n int;d int;rolls int;pos int;nextpos int;old int;idx int;captured boolean:=false;legal boolean:=false; extra boolean:=false;
begin
 select * into t from app.tents where id=p_room for update;g:=t.game;
 if not found or t.kind<>'ludo' or g is null or not app.tent_inside(p_room,v) or g->>'winner' is not null or p_version is null or (g->>'version')::int<>p_version then raise exception 'not_allowed';end if;
 turn:=(g->>'turn')::int;n:=(g->>'players')::int;d:=(g->>'dice')::int;rolls:=(g->>'rolls')::int;
 if not exists(select 1 from app.tent_seats where room=p_room and member=v and slot=turn) then raise exception 'not_your_turn';end if;
 if p_action='roll' and d is null then
   d:=1+floor(random()*6)::int;g:=jsonb_set(g,'{lastDie}',to_jsonb(d));rolls:=case when d=6 then rolls+1 else 0 end;
   for j in 0..3 loop pos:=(g->'pieces'->turn->>j)::int;legal:=legal or (pos=-1 and d=6) or (pos>=0 and pos<56 and pos+d<=56);end loop;
   if rolls>=3 or (not legal and d<>6) then turn:=(turn+1)%n;d:=null;rolls:=0;
   elsif not legal then d:=null;end if;
 elsif p_action='move' and d is not null and p_piece between 0 and 3 then
   pos:=(g->'pieces'->turn->>p_piece)::int;
   if not ((pos=-1 and d=6) or (pos>=0 and pos<56 and pos+d<=56)) then raise exception 'bad_move';end if;
   nextpos:=case when pos=-1 then 0 else pos+d end;
   g:=jsonb_set(g,array['pieces',turn::text,p_piece::text],to_jsonb(nextpos));
   idx:=(turn*13+nextpos)%52;
   if nextpos<51 and idx not in (0,8,13,21,26,34,39,47) then
     for a in 0..n-1 loop if a<>turn then for b in 0..3 loop old:=(g->'pieces'->a->>b)::int;if old>=0 and old<51 and (a*13+old)%52=idx then g:=jsonb_set(g,array['pieces',a::text,b::text],'-1');captured:=true;end if;end loop;end if;end loop;
   end if;
   if g->'pieces'->turn='[56,56,56,56]'::jsonb then g:=jsonb_set(g,'{winner}',to_jsonb(turn));
   elsif not (d=6 or captured or nextpos=56) then turn:=(turn+1)%n;rolls:=0;end if;
   d:=null;
 else raise exception 'bad_move';end if;
 g:=g||jsonb_build_object('turn',turn,'dice',d,'rolls',rolls,'version',p_version+1);
 update app.tents set game=g where id=p_room;
end $$;
-- Explicit grants only.
revoke all on function public.tents_list(text), public.tent_create(text,int,text),public.tent_join(uuid),public.tent_snapshot(uuid),public.tent_leave(uuid),public.tent_kick(uuid,uuid),public.tent_mute(uuid,boolean),public.tent_message(uuid,text),public.tent_signal(uuid,uuid,jsonb),public.tent_signals(uuid,bigint),public.tent_start(uuid),public.tent_play(uuid,text,int,int) from public,anon,authenticated;
grant execute on function public.tents_list(text),public.tent_create(text,int,text),public.tent_join(uuid),public.tent_snapshot(uuid),public.tent_leave(uuid),public.tent_kick(uuid,uuid),public.tent_mute(uuid,boolean),public.tent_message(uuid,text),public.tent_signal(uuid,uuid,jsonb),public.tent_signals(uuid,bigint),public.tent_start(uuid),public.tent_play(uuid,text,int,int) to authenticated;
commit;
