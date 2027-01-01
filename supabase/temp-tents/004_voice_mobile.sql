-- Temporary tents project only: raise capacity without deleting or altering existing seats.
begin;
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
   if (select count(*) from app.tent_seats where room=p_room)>=36 then raise exception 'room_full';end if;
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
  (select coalesce(jsonb_agg(app.mini_id(p.member) order by p.slot nulls last,p.seen desc),'[]'::jsonb) from (select member,slot,seen from app.tent_seats where room=t.id and seen>now()-interval '45 seconds' order by slot nulls last,seen desc limit 4) p) members
  from app.tents t left join app.tent_seats s on s.room=t.id and s.seen>now()-interval '45 seconds'
  where app.tent_allowed(t.id,v) and (t.title ilike '%'||left(coalesce(p_q,''),48)||'%' or t.id::text=left(p_q,36))
  group by t.id having count(s.member)>0 order by count(s.member) desc,t.created_at desc limit 40) x);
end $$;
commit;
