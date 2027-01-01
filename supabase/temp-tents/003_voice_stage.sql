-- Temporary tents project only. Add seats and listeners without removing existing members/history.
begin;
alter table app.tent_seats drop constraint tent_seats_slot_check;
alter table app.tent_seats alter column slot drop not null;
alter table app.tent_seats add constraint tent_seats_slot_check check(slot between 0 and 8);
alter table app.tent_seats add column hand_raised boolean not null default false;
-- Null slot denotes a listener. Postgres unique(room,slot) continues to protect occupied seats.
create or replace function public.tent_join(p_room uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); n int; t app.tents;
begin
 perform app.hit('tent_join:'||v,15,60);
 select * into t from app.tents where id=p_room for update;
 if not found or not app.tent_allowed(p_room,v) then raise exception 'not_allowed'; end if;
 if t.kind='ludo' and t.game is not null and not exists(select 1 from app.tent_seats where room=p_room and member=v) then raise exception 'game_started'; end if;
 delete from app.tent_seats where room=p_room and seen<=now()-interval '45 seconds' and t.game is null;
 if exists(select 1 from app.tent_seats where room=p_room and member=v) then update app.tent_seats set seen=now() where room=p_room and member=v; return;end if;
 if t.kind='voice' then
   if (select count(*) from app.tent_seats where room=p_room)>=21 then raise exception 'room_full';end if;
   n:=case when v=t.owner and not exists(select 1 from app.tent_seats where room=p_room and slot=0) then 0 else null end;
 else
   select i into n from generate_series(0,3) i where not exists(select 1 from app.tent_seats where room=p_room and slot=i) order by i limit 1;
   if n is null then raise exception 'room_full';end if;
 end if;
 insert into app.tent_seats(room,member,slot) values(p_room,v,n);
end $$;
create or replace function public.tents_list(p_q text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.people desc,x.created_at desc),'[]'::jsonb) from
 (select t.id,t.title,t.theme,t.kind,t.owner,t.created_at,count(s.member)::int people,
  count(s.slot)::int speakers,count(s.member) filter(where s.slot is null)::int listeners,
  coalesce(jsonb_agg(app.mini_id(s.member) order by s.slot nulls last,s.seen desc) filter(where s.member is not null),'[]'::jsonb) members
  from app.tents t left join app.tent_seats s on s.room=t.id and s.seen>now()-interval '45 seconds'
  where app.tent_allowed(t.id,v) and (t.title ilike '%'||left(coalesce(p_q,''),48)||'%' or t.id::text=left(p_q,36))
  group by t.id having count(s.member)>0 order by count(s.member) desc,t.created_at desc limit 40) x);
end $$;
create or replace function public.tent_snapshot(p_room uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if not app.tent_inside(p_room,v) then raise exception 'not_allowed';end if;
 update app.tent_seats set seen=now() where room=p_room and member=v;
 return (select jsonb_build_object('id',t.id,'title',t.title,'owner',t.owner,'theme',t.theme,'kind',t.kind,'game',t.game,
 'members',(select coalesce(jsonb_agg(app.mini_id(s.member)||jsonb_build_object('slot',s.slot,'muted',s.muted,'hand_raised',s.hand_raised,'online',s.seen>now()-interval '45 seconds') order by s.slot nulls last,s.seen desc),'[]') from app.tent_seats s where s.room=t.id and (t.game is not null or s.seen>now()-interval '45 seconds')),
 'messages',(select coalesce(jsonb_agg(to_jsonb(m) order by m.id),'[]') from (select id,app.mini_id(sender) as sender,body,created_at from app.tent_messages where room=t.id and not app.blocked(v,sender) order by id desc limit 30)m))
 from app.tents t where t.id=p_room);
end $$;
create function app.tent_raise(r uuid,p_raised boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if p_raised is null or not app.tent_inside(r,v) or not exists(select 1 from app.tents where id=r and kind='voice') then raise exception 'not_allowed';end if;
 perform app.hit('tent_raise:'||v,12,60);
 update app.tent_seats set hand_raised=p_raised where room=r and member=v and slot is null;
 if not found then raise exception 'not_allowed';end if;
end $$;
create function app.tent_seat(r uuid,p_user uuid,p_grant boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); t app.tents; n int;
begin
 if p_user is null or p_grant is null then raise exception 'bad_input';end if;
 select * into t from app.tents where id=r for update;
 if not found or t.kind<>'voice' or not app.tent_inside(r,v) or not app.tent_inside(r,p_user) or p_user=t.owner then raise exception 'not_allowed';end if;
 if p_grant then
   if v<>t.owner then raise exception 'forbidden';end if;
   if not exists(select 1 from app.tent_seats where room=r and member=p_user and slot is null and hand_raised) then raise exception 'not_allowed';end if;
   delete from app.tent_seats where room=r and seen<=now()-interval '45 seconds';
   select i into n from generate_series(1,8) i where not exists(select 1 from app.tent_seats where room=r and slot=i) order by i limit 1;
   if n is null then raise exception 'stage_full';end if;
   update app.tent_seats set slot=n,hand_raised=false,muted=true,voice_id=null where room=r and member=p_user and slot is null;
 else
   if v<>t.owner and v<>p_user then raise exception 'forbidden';end if;
   update app.tent_seats set slot=null,hand_raised=false,muted=true,voice_id=null where room=r and member=p_user and slot is not null;
 end if;
 if not found then raise exception 'not_allowed';end if;
 delete from app.tent_signals where room=r and (sender=p_user or recipient=p_user);
end $$;
create or replace function app.voice_mute(r uuid,s uuid,m boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if m is null or not app.tent_inside(r,v) then raise exception 'not_allowed';end if;
 update app.tent_seats set muted=m where room=r and member=v and voice_id=s and (m or slot is not null);
 if not found then raise exception 'not_allowed';end if;
end $$;
-- Legacy mute may only close a microphone; a listener cannot use it to become a speaker.
create or replace function public.tent_mute(p_room uuid,p_muted boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
 if not app.tent_inside(p_room,v) then raise exception 'not_allowed';end if;
 update app.tent_seats set muted=p_muted where room=p_room and member=v and (p_muted or slot is not null);
 if not found then raise exception 'not_allowed';end if;
end $$;
create or replace function app.voice_signal(r uuid,recipient uuid,p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); f uuid; t uuid; fs int; ts int;
begin
 if not app.tent_inside(r,v) or not app.tent_inside(r,recipient) or recipient=v or app.blocked(v,recipient) then raise exception 'not_allowed';end if;
 select voice_id,slot into f,fs from app.tent_seats where room=r and member=v;
 select voice_id,slot into t,ts from app.tent_seats where room=r and member=recipient;
 if fs is null and ts is null then raise exception 'not_allowed';end if;
 if f is null or t is null or p->>'fromSession' is distinct from f::text or p->>'toSession' is distinct from t::text then raise exception 'stale_voice';end if;
 if p->>'type' not in ('offer','answer','ice') or p->>'type' is null or octet_length(p::text)>20000 then raise exception 'bad_input';end if;
 perform public.tent_signal(r,recipient,p);
end $$;
-- Preserve all existing bridge actions and grants; only add two role operations.
create or replace function public.tents_bridge_dispatch(p_user jsonb,p_blocks uuid[],p_action text,p_args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v uuid:=(p_user->>'id')::uuid; r uuid; res jsonb; mini jsonb;
begin
if v is null or p_user->'minor' is distinct from 'false'::jsonb or jsonb_typeof(p_args) is distinct from 'object'
 or jsonb_typeof(p_user->'name')<>'string' or jsonb_typeof(p_user->'username')<>'string'
 or jsonb_typeof(p_user->'avatar')<>'string' or cardinality(p_blocks)>5000 then raise exception 'bad_input';end if;
-- Serialize per actor to prevent stale block updates from racing another action.
perform pg_advisory_xact_lock(hashtextextended(v::text,0));
mini:=jsonb_build_object('id',v,'name',left(p_user->>'name',30),'username',left(p_user->>'username',20),'avatar',left(p_user->>'avatar',80),
'frame',left(coalesce(p_user->>'frame','none'),16),'level',coalesce((p_user->>'level')::int,0),
'staff',coalesce((p_user->>'staff')::boolean,false),'premium',coalesce((p_user->>'premium')::boolean,false),'verified',coalesce((p_user->>'verified')::boolean,false));
insert into app.profiles(id,is_minor,mini) values(v,false,mini) on conflict(id) do update set mini=excluded.mini,is_minor=false,updated_at=now() where app.profiles.mini is distinct from excluded.mini or app.profiles.is_minor or app.profiles.updated_at<now()-interval '1 hour';
delete from app.blocks b where b.blocker=v and not (b.blocked=any(coalesce(p_blocks,'{}'::uuid[])));
insert into app.blocks(blocker,blocked) select v,x from unnest(coalesce(p_blocks,'{}'::uuid[])) x where x<>v on conflict do nothing;
perform set_config('mj.bridge_actor',v::text,true);
begin
perform app.hit('bridge:'||v,180,60);
if p_action<>'tents_list' and p_action<>'tent_create' then r:=(p_args->>'p_room')::uuid;if r is null then raise exception 'bad_input';end if; end if;
case p_action
when 'tents_list' then res:=public.tents_list(left(coalesce(p_args->>'p_q',''),48));
when 'tent_create' then perform app.tent_cleanup();res:=to_jsonb(public.tent_create(p_args->>'p_title',(p_args->>'p_theme')::int,p_args->>'p_kind'));
when 'tent_join' then perform public.tent_join(r);
when 'tent_raise' then perform app.tent_raise(r,(p_args->>'p_raised')::boolean);
when 'tent_seat' then perform app.tent_seat(r,(p_args->>'p_user')::uuid,(p_args->>'p_grant')::boolean);
when 'tent_snapshot' then res:=app.tent_sync(r,(p_args->>'p_session')::uuid,(p_args->>'p_after')::bigint);
when 'tent_leave' then perform public.tent_leave(r);
when 'tent_kick' then perform public.tent_kick(r,(p_args->>'p_user')::uuid);
when 'tent_mute' then perform public.tent_mute(r,(p_args->>'p_muted')::boolean);
when 'tent_message' then perform public.tent_message(r,p_args->>'p_body');
when 'tent_voice_connect' then perform app.voice_connect(r,(p_args->>'p_session')::uuid);
when 'tent_voice_disconnect' then perform app.voice_disconnect(r,(p_args->>'p_session')::uuid);
when 'tent_voice_mute' then perform app.voice_mute(r,(p_args->>'p_session')::uuid,(p_args->>'p_muted')::boolean);
when 'tent_signal' then perform app.voice_signal(r,(p_args->>'p_to')::uuid,p_args->'p_payload');
when 'tent_start' then perform public.tent_start(r);
when 'tent_play' then perform public.tent_play(r,p_args->>'p_action',(p_args->>'p_piece')::int,(p_args->>'p_version')::int);
else raise exception 'bad_input';
end case;
return res;
exception when others then return jsonb_build_object('bridge_error',sqlerrm);
end;
end $$;
revoke all on function public.tents_bridge_dispatch(jsonb,uuid[],text,jsonb) from public,anon,authenticated;
grant execute on function public.tents_bridge_dispatch(jsonb,uuid[],text,jsonb) to service_role;
revoke all on all functions in schema app from public,anon,authenticated;
commit;
