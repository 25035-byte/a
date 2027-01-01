-- Apply after 001_identity.sql and the existing 0010_tents.sql in the TEMPORARY project.
begin;
alter table app.tent_seats add column voice_id uuid;
-- All old RPCs are private implementation details on this project.
revoke all on function public.tents_list(text),public.tent_create(text,int,text),public.tent_join(uuid),public.tent_snapshot(uuid),public.tent_leave(uuid),public.tent_kick(uuid,uuid),public.tent_mute(uuid,boolean),public.tent_message(uuid,text),public.tent_signal(uuid,uuid,jsonb),public.tent_signals(uuid,bigint),public.tent_start(uuid),public.tent_play(uuid,text,int,int) from public,anon,authenticated;
create function app.voice_connect(r uuid,s uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
if s is null or not app.tent_inside(r,v) or not exists(select 1 from app.tents where id=r and kind='voice') then raise exception 'not_allowed';end if;
perform app.hit('voice:'||v,12,60);
update app.tent_seats set voice_id=s, muted=true where room=r and member=v;
delete from app.tent_signals where room=r and (sender=v or recipient=v);
end $$;
create function app.voice_disconnect(r uuid,s uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
update app.tent_seats set voice_id=null,muted=true where room=r and member=v and voice_id=s;
end $$;
create function app.voice_mute(r uuid,s uuid,m boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user();
begin
if m is null or not app.tent_inside(r,v) then raise exception 'not_allowed';end if;
update app.tent_seats set muted=m where room=r and member=v and voice_id=s;
if not found then raise exception 'not_allowed';end if;
end $$;
create function app.voice_signal(r uuid,recipient uuid,p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); f uuid; t uuid;
begin
if not app.tent_inside(r,v) or not app.tent_inside(r,recipient) or recipient=v or app.blocked(v,recipient) then raise exception 'not_allowed';end if;
select voice_id into f from app.tent_seats where room=r and member=v;
select voice_id into t from app.tent_seats where room=r and member=recipient;
if f is null or t is null or p->>'fromSession' is distinct from f::text or p->>'toSession' is distinct from t::text then raise exception 'stale_voice';end if;
if p->>'type' not in ('offer','answer','ice') or p->>'type' is null or octet_length(p::text)>20000 then raise exception 'bad_input';end if;
perform public.tent_signal(r,recipient,p);
end $$;
create function app.tent_sync(r uuid,s uuid,a bigint) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid:=app.tent_user(); d jsonb; signals jsonb:='[]';
begin
d:=public.tent_snapshot(r);
-- Expose only active, opt-in voice session IDs to actual members.
d:=jsonb_set(d,'{members}',(select coalesce(jsonb_agg(m||jsonb_build_object('voice_id',case when t.seen>now()-interval '45 seconds' then t.voice_id else null end) order by t.slot),'[]'::jsonb)
from jsonb_array_elements(d->'members') m join app.tent_seats t on t.room=r and t.member=(m->>'id')::uuid));
if s is not null and exists(select 1 from app.tent_seats where room=r and member=v and voice_id=s) then
 signals:=(select coalesce(jsonb_agg(x order by (x->>'id')::bigint),'[]'::jsonb) from jsonb_array_elements(public.tent_signals(r,greatest(coalesce(a,0),0))) x
 where x->'payload'->>'toSession'=s::text);
end if;
return d||jsonb_build_object('signals',signals);
end $$;

-- Invokable only by the Edge Function's service role. The client never sets the actor.
-- Minimal public profile and block IDs are refreshed from the ORIGINAL authenticated RPC.
create function public.tents_bridge_dispatch(p_user jsonb,p_blocks uuid[],p_action text,p_args jsonb) returns jsonb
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
-- Remove expired signaling and old room data through bounded maintenance on create.
create or replace function app.tent_cleanup() returns void language plpgsql security definer set search_path='' as $$
begin
delete from app.tent_signals where id in (select id from app.tent_signals where created_at<now()-interval '2 minutes' limit 1000);
delete from app.tents where id in (select id from app.tents where created_at<now()-interval '24 hours' limit 50);
delete from app.profiles where id in (select p.id from app.profiles p where p.updated_at<now()-interval '7 days' and not exists(select 1 from app.tents t where t.owner=p.id) and not exists(select 1 from app.tent_seats s where s.member=p.id) and not exists(select 1 from app.tent_messages m where m.sender=p.id) and not exists(select 1 from app.tent_signals s where s.sender=p.id or s.recipient=p.id) limit 100);
delete from app.rate_limits where key in (select key from app.rate_limits where started<now()-interval '2 days' limit 500);
end $$;
revoke all on function app.tent_cleanup() from public,anon,authenticated;
commit;
