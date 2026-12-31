-- Groups and conversations
create or replace function app.group_json(g app.groups, v uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',g.id,'slug',g.slug,'name',g.name,'name_fr',g.name_fr,'description',g.description,'description_fr',g.description_fr,
    'icon',g.icon,'hue',g.hue,'cover',g.cover,'category',g.category,'private',g.is_private,'official',g.official,'members',g.members,'posts',g.posts,'created_at',g.created_at,
    'state',(select state from app.group_members where group_id=g.id and user_id=v),'role',app.group_role(g.id,v))
$$;
create or replace function public.groups_list(p_mode text default 'discover', p_q text default null, p_category text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); q text := replace(replace(app.norm(coalesce(p_q,'')),'%',''),'_','\_'); ints text[];
begin
  select interests into ints from app.profiles where id=v;
  return (select coalesce(jsonb_agg(app.group_json(x::app.groups,v)),'[]') from (
    select g.* from app.groups g where g.status='visible' and (p_category is null or g.category=p_category) and (q='' or g.norm like '%'||q||'%')
      and case when p_mode='mine' then app.group_role(g.id,v) is not null when p_mode='suggested' then not exists(select 1 from app.group_members where group_id=g.id and user_id=v) else true end
    order by case when p_mode='suggested' and g.category=any(ints) then 0 else 1 end, g.members desc, g.id limit 40) x);
end $$;
create or replace function app.group_by_slug(s text) returns app.groups language plpgsql stable security definer set search_path='' as $$
declare g app.groups;
begin
  select * into g from app.groups where slug=s and status='visible'; if not found then raise exception 'not_found'; end if; return g;
end $$;
create or replace function public.group_get(p_slug text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); g app.groups := app.group_by_slug(p_slug); r text := app.group_role(g.id,v);
begin
  return app.group_json(g,v) || jsonb_build_object('rules',g.rules,'rules_fr',g.rules_fr,
    'invite_code',case when r is not null then g.invite_code end,
    'pending',case when r in ('owner','admin','moderator') then (select count(*) from app.group_members where group_id=g.id and state='pending') else 0 end);
end $$;
create or replace function public.group_save(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); g app.groups; gid bigint := (p->>'id')::bigint;
begin
  perform app.check_text(coalesce(p->>'name','')||' '||coalesce(p->>'description','')||' '||coalesce(p->>'rules',''));
  if char_length(trim(coalesce(p->>'name',''))) not between 3 and 40 then raise exception 'bad_name'; end if;
  if (p->>'cover') is not null and (p->>'cover') !~ '^(p-[0-9]{1,2}-[0-9]{1,2}|c/[0-9a-f-]{36}\.(webp|jpg))$' then raise exception 'bad_input'; end if;
  if gid is null then
    perform app.hit('group:'||v, 3, 86400);
    insert into app.groups(slug,name,description,rules,icon,hue,cover,category,is_private,owner_id)
    values ('g'||encode(extensions.gen_random_bytes(5),'hex'), trim(p->>'name'), left(coalesce(p->>'description',''),400), left(coalesce(p->>'rules',''),1500),
      left(coalesce(p->>'icon','users'),20), coalesce((p->>'hue')::int,0), coalesce(p->>'cover','p-0-0'), left(coalesce(p->>'category','society'),20), coalesce((p->>'private')::boolean,false), v) returning * into g;
    insert into app.group_members(group_id,user_id,role) values (g.id,v,'owner');
  else
    if coalesce(app.group_role(gid,v),'') not in ('owner','admin') then raise exception 'forbidden'; end if;
    update app.groups set name=trim(p->>'name'), description=left(coalesce(p->>'description',description),400), rules=left(coalesce(p->>'rules',rules),1500),
      icon=left(coalesce(p->>'icon',icon),20), hue=coalesce((p->>'hue')::int,hue), cover=coalesce(p->>'cover',cover), category=left(coalesce(p->>'category',category),20),
      is_private=coalesce((p->>'private')::boolean,is_private) where id=gid returning * into g;
  end if;
  return public.group_get(g.slug);
end $$;
create or replace function public.group_join(p_slug text, p_code text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); g app.groups := app.group_by_slug(p_slug); st text; m uuid;
begin
  perform app.hit('join:'||v, 40, 3600);
  st := case when g.is_private and p_code is distinct from g.invite_code then 'pending' else 'active' end;
  insert into app.group_members(group_id,user_id,state) values (g.id,v,st)
  on conflict (group_id,user_id) do update set state=excluded.state where app.group_members.state='pending' and excluded.state='active';
  if st='pending' and found then
    for m in select user_id from app.group_members where group_id=g.id and role in ('owner','admin') and state='active' loop perform app.notify(m,'join_request',v,false,null,null,g.id); end loop;
  end if;
  if (select state from app.group_members where group_id=g.id and user_id=v)='banned' then raise exception 'group_banned'; end if;
  return public.group_get(p_slug);
end $$;
create or replace function public.group_by_invite(p_code text) returns jsonb language sql stable security definer set search_path='' as $$
  select app.group_json(g,app.me()) from app.groups g where g.invite_code=p_code and g.status='visible'
$$;
create or replace function public.group_leave(p_slug text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); g app.groups := app.group_by_slug(p_slug);
begin
  if app.group_role(g.id,v)='owner' then
    if exists(select 1 from app.group_members where group_id=g.id and user_id<>v and state='active') then raise exception 'owner_must_transfer'; end if;
    delete from app.groups where id=g.id; return;
  end if;
  delete from app.group_members where group_id=g.id and user_id=v and state<>'banned';
  delete from app.conv_members m using app.conversations c where c.group_id=g.id and m.conv_id=c.id and m.user_id=v;
end $$;
create or replace function public.group_members_list(p_slug text, p_state text default 'active', p_after timestamptz default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); g app.groups := app.group_by_slug(p_slug); r text := app.group_role(g.id,v);
begin
  if (g.is_private and r is null) or (p_state<>'active' and coalesce(r,'') not in ('owner','admin','moderator')) then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(app.mini(p)||jsonb_build_object('group_role',m.role,'state',m.state,'at',m.joined_at) order by array_position(array['owner','admin','moderator','member'],m.role), m.joined_at),'[]')
    from (select * from app.group_members where group_id=g.id and state=p_state and joined_at>coalesce(p_after,'-infinity') order by joined_at limit 60) m join app.profiles p on p.id=m.user_id);
end $$;
create or replace function public.group_member_action(p_slug text, p_user uuid, p_action text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); g app.groups := app.group_by_slug(p_slug); r text := app.group_role(g.id,v); t app.group_members; rk text[] := array['member','moderator','admin','owner'];
begin
  select * into t from app.group_members where group_id=g.id and user_id=p_user;
  if t.user_id is null or v=p_user or coalesce(array_position(rk,r),0) < 2 or array_position(rk,r) <= array_position(rk,t.role) then raise exception 'forbidden'; end if;
  if p_action='approve' and t.state='pending' then update app.group_members set state='active' where group_id=g.id and user_id=p_user; perform app.notify(p_user,'join_approved',null,false,null,null,g.id);
  elsif p_action in ('reject','remove') then delete from app.group_members where group_id=g.id and user_id=p_user;
  elsif p_action='ban' then update app.group_members set state='banned', role='member' where group_id=g.id and user_id=p_user;
  elsif p_action='unban' and t.state='banned' then delete from app.group_members where group_id=g.id and user_id=p_user;
  elsif p_action in ('moderator','member','admin') and r in ('owner','admin') and array_position(rk,p_action)<array_position(rk,r) then update app.group_members set role=p_action where group_id=g.id and user_id=p_user and state='active';
  elsif p_action='transfer' and r='owner' and t.state='active' then
    update app.group_members set role='admin' where group_id=g.id and user_id=v; update app.group_members set role='owner' where group_id=g.id and user_id=p_user; update app.groups set owner_id=p_user where id=g.id;
  else raise exception 'forbidden'; end if;
  if p_action in ('remove','ban') then delete from app.conv_members m using app.conversations c where c.group_id=g.id and m.conv_id=c.id and m.user_id=p_user; end if;
end $$;
create or replace function public.group_invite(p_slug text, p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); g app.groups := app.group_by_slug(p_slug);
begin
  perform app.hit('invite:'||v, 30, 3600);
  if app.group_role(g.id,v) is null then raise exception 'forbidden'; end if;
  if exists(select 1 from app.group_members where group_id=g.id and user_id=p_user) or app.blocked(v,p_user) then return; end if;
  if (select is_minor from app.profiles where id=p_user) and not exists(select 1 from app.follows where follower=p_user and followee=v) then return; end if;
  if exists(select 1 from app.notifications where user_id=p_user and type='group_invite' and group_id=g.id and created_at>now()-interval '7 days') then return; end if;
  perform app.notify(p_user,'group_invite',v,false,null,null,g.id,jsonb_build_object('code',g.invite_code));
end $$;
create or replace function public.pin_post(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts;
begin
  select * into p from app.posts where id=p_id;
  if p.group_id is null or coalesce(app.group_role(p.group_id,v),'') not in ('owner','admin','moderator') then raise exception 'forbidden'; end if;
  if p_on and (select count(*) from app.posts where group_id=p.group_id and pinned_at is not null)>=3 then raise exception 'too_many_pins'; end if;
  update app.posts set pinned_at=case when p_on then now() end where id=p_id;
end $$;

-- Conversations ----------------------------------------------------------------
create or replace function app.member(c uuid, v uuid) returns app.conv_members language plpgsql stable security definer set search_path='' as $$
declare m app.conv_members;
begin
  select * into m from app.conv_members where conv_id=c and user_id=v and state in ('active','request');
  if not found then raise exception 'not_found'; end if; return m;
end $$;
create or replace function app.msg_json(m app.messages) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',m.id,'conv_id',m.conv_id,'sender',case when m.sender_id is null then null else app.mini_id(m.sender_id) end,'kind',m.kind,
    'body',case when m.deleted_at is null then m.body else '' end,'media',case when m.deleted_at is null then m.media end,'deleted',m.deleted_at is not null,
    'created_at',m.created_at,'edited',m.edited_at is not null,
    'reply',(select jsonb_build_object('id',r.id,'name',(select name from app.profiles where id=r.sender_id),'kind',r.kind,'body',case when r.deleted_at is null then left(r.body,80) else '' end) from app.messages r where r.id=m.reply_to),
    'reactions',(select coalesce(jsonb_agg(jsonb_build_object('emoji',emoji,'user',user_id)),'[]') from app.message_reactions where message_id=m.id))
$$;
create or replace function app.conv_json(c app.conversations, m app.conv_members, v uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',c.id,'kind',c.kind,'title',coalesce(g.name,c.title),'title_fr',g.name_fr,'hue',coalesce(g.hue,c.hue),'icon',g.icon,'group_slug',g.slug,
    'state',m.state,'role',m.role,'pinned',m.pinned_at is not null,'muted',m.muted,'archived',m.archived,'read_id',m.read_id,'last_at',c.last_at,
    'members',(select count(*) from app.conv_members where conv_id=c.id and state in ('active','request')),
    'unread',(select count(*) from (select 1 from app.messages x where x.conv_id=c.id and x.id>greatest(m.read_id,m.cleared_id) and x.sender_id is distinct from v and x.deleted_at is null limit 99) z),
    'last',(select app.msg_json(x) from app.messages x where x.conv_id=c.id and x.id>m.cleared_id order by x.id desc limit 1),
    'peer',case when c.kind='dm' then (select app.mini(p)||jsonb_build_object('last_seen',app.seen(p,v),'accepted',o.state='active',
        'delivered_id',o.delivered_id,'read_id',case when coalesce((p.settings->>'hide_read')::boolean,false) then 0 else o.read_id end,
        'blocked',exists(select 1 from app.blocks where blocker=v and blocked=p.id))
      from app.conv_members o join app.profiles p on p.id=o.user_id where o.conv_id=c.id and o.user_id<>v limit 1) end)
  from (select 1) one left join app.groups g on g.id=c.group_id
$$;
create or replace function public.conv_list() returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  -- opening the list is what marks messages as delivered to this member
  update app.conv_members m set delivered_id=c.last_id from app.conversations c where m.user_id=v and c.id=m.conv_id and m.state='active' and m.delivered_id<c.last_id;
  return (select coalesce(jsonb_agg(app.conv_json(c,m,v) order by m.pinned_at desc nulls last, c.last_at desc),'[]')
    from app.conv_members m join app.conversations c on c.id=m.conv_id where m.user_id=v and m.state in ('active','request') and (c.last_id>m.cleared_id or c.kind<>'dm'));
end $$;
create or replace function public.conv_get(p_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); m app.conv_members := app.member(p_id,v); c app.conversations;
begin
  select * into c from app.conversations where id=p_id;
  return app.conv_json(c,m,v) || jsonb_build_object('people',(select coalesce(jsonb_agg(app.mini(p)||jsonb_build_object('role',o.role)),'[]')
    from (select * from app.conv_members where conv_id=p_id and state in ('active','request') order by role desc, joined_at limit 100) o join app.profiles p on p.id=o.user_id));
end $$;
create or replace function public.conv_dm(p_user uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); k text := least(v,p_user)::text||':'||greatest(v,p_user)::text; c uuid;
begin
  select id into c from app.conversations where dm_key=k;
  if c is not null then return c; end if;
  if not app.can_dm(v,p_user) then raise exception 'cannot_message'; end if;
  perform app.hit('dm:'||v, 15, 3600);
  insert into app.conversations(kind,dm_key,created_by) values ('dm',k,v) returning id into c;
  insert into app.conv_members(conv_id,user_id,state) values (c,v,'active'),
    (c,p_user,case when exists(select 1 from app.follows where follower=p_user and followee=v) then 'active' else 'request' end);
  return c;
end $$;
create or replace function public.conv_create(p_title text, p_users uuid[]) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); c uuid; u uuid; t text := trim(coalesce(p_title,''));
begin
  perform app.hit('conv:'||v, 10, 86400);
  if char_length(t) not between 2 and 40 then raise exception 'bad_name'; end if;
  if coalesce(array_length(p_users,1),0) not between 1 and 49 then raise exception 'bad_input'; end if;
  perform app.check_text(t);
  insert into app.conversations(kind,title,created_by,hue) values ('group',t,v,(random()*9)::int) returning id into c;
  insert into app.conv_members(conv_id,user_id,role) values (c,v,'owner');
  foreach u in array p_users loop
    if app.can_dm(v,u) then
      insert into app.conv_members(conv_id,user_id,state) values (c,u,case when exists(select 1 from app.follows where follower=u and followee=v) then 'active' else 'request' end) on conflict do nothing;
      perform app.emit('user:'||u,'conversation',jsonb_build_object('conv_id',c));
    end if;
  end loop;
  return c;
end $$;
create or replace function public.conv_add(p_id uuid, p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); m app.conv_members := app.member(p_id,v);
begin
  if m.role<>'owner' or (select kind from app.conversations where id=p_id)<>'group' then raise exception 'forbidden'; end if;
  if not app.can_dm(v,p_user) then raise exception 'cannot_message'; end if;
  if (select count(*) from app.conv_members where conv_id=p_id)>=50 then raise exception 'full'; end if;
  insert into app.conv_members(conv_id,user_id,state,cleared_id,read_id) select p_id,p_user,case when exists(select 1 from app.follows where follower=p_user and followee=v) then 'active' else 'request' end,last_id,last_id from app.conversations where id=p_id on conflict do nothing;
  perform app.emit('user:'||p_user,'conversation',jsonb_build_object('conv_id',p_id));
end $$;
create or replace function public.conv_remove(p_id uuid, p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); m app.conv_members := app.member(p_id,v);
begin
  if m.role<>'owner' or v=p_user or (select kind from app.conversations where id=p_id)<>'group' then raise exception 'forbidden'; end if;
  delete from app.conv_members where conv_id=p_id and user_id=p_user;
  perform app.emit('user:'||p_user,'conversation',jsonb_build_object('conv_id',p_id));
end $$;
create or replace function public.group_chat(p_slug text) returns uuid language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); g app.groups := app.group_by_slug(p_slug); c app.conversations;
begin
  if app.group_role(g.id,v) is null then raise exception 'not_member'; end if;
  insert into app.conversations(kind,group_id) values ('community',g.id) on conflict (group_id) do nothing;
  select * into c from app.conversations where group_id=g.id;
  insert into app.conv_members(conv_id,user_id,read_id) values (c.id,v,c.last_id) on conflict do nothing;
  return c.id;
end $$;
create or replace function public.conv_action(p_id uuid, p_action text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); m app.conv_members := app.member(p_id,v); nxt uuid;
begin
  case p_action
    when 'pin' then update app.conv_members set pinned_at=now() where conv_id=p_id and user_id=v;
    when 'unpin' then update app.conv_members set pinned_at=null where conv_id=p_id and user_id=v;
    when 'mute' then update app.conv_members set muted=true where conv_id=p_id and user_id=v;
    when 'unmute' then update app.conv_members set muted=false where conv_id=p_id and user_id=v;
    when 'archive' then update app.conv_members set archived=true where conv_id=p_id and user_id=v;
    when 'unarchive' then update app.conv_members set archived=false where conv_id=p_id and user_id=v;
    when 'accept' then update app.conv_members set state='active' where conv_id=p_id and user_id=v; perform app.emit('conv:'||p_id,'accepted','{}');
    when 'decline' then update app.conv_members set state='declined' where conv_id=p_id and user_id=v and state='request';
    when 'clear' then update app.conv_members set cleared_id=(select last_id from app.conversations where id=p_id) where conv_id=p_id and user_id=v;
    when 'leave' then
      if (select kind from app.conversations where id=p_id)='dm' then raise exception 'bad_input'; end if;
      delete from app.conv_members where conv_id=p_id and user_id=v;
      if m.role='owner' then
        select user_id into nxt from app.conv_members where conv_id=p_id and state='active' order by joined_at limit 1;
        if nxt is null then delete from app.conversations where id=p_id; else update app.conv_members set role='owner' where conv_id=p_id and user_id=nxt; end if;
      end if;
    else raise exception 'bad_input';
  end case;
end $$;

create or replace function public.messages_list(p_conv uuid, p_before bigint default null, p_after bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); m app.conv_members := app.member(p_conv,v);
begin
  if p_after is not null then
    return (select coalesce(jsonb_agg(app.msg_json(x::app.messages) order by x.id),'[]') from (select * from app.messages where conv_id=p_conv and id>greatest(p_after,m.cleared_id) order by id limit 100) x);
  end if;
  return (select coalesce(jsonb_agg(app.msg_json(x::app.messages) order by x.id),'[]') from (select * from app.messages where conv_id=p_conv and id<coalesce(p_before,9223372036854775807) and id>m.cleared_id order by id desc limit 30) x);
end $$;

create or replace function public.message_send(p_conv uuid, p_kind text, p_body text default '', p_media jsonb default null, p_reply bigint default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); m app.conv_members := app.member(p_conv,v); c app.conversations; r app.messages; o app.conv_members; b text := trim(coalesce(p_body,'')); j jsonb; u record; n int; nm text;
begin
  perform app.hit('msg:'||v, 40, 60);
  select * into c from app.conversations where id=p_conv;
  if m.state='request' then update app.conv_members set state='active' where conv_id=p_conv and user_id=v; end if; -- replying accepts the request
  if p_kind not in ('text','image','voice') or char_length(b)>2000 or (p_kind='text' and b='') then raise exception 'empty'; end if;
  if p_kind<>'text' then
    if coalesce(p_media->>'path','') not like p_conv||'/%' or not exists(select 1 from storage.objects where bucket_id='chat' and name=p_media->>'path' and owner_id=v::text) then raise exception 'bad_input'; end if;
    p_media := jsonb_build_object('path',p_media->>'path','w',(p_media->>'w')::int,'h',(p_media->>'h')::int,'secs',(p_media->>'secs')::int);
  else p_media := null; end if;
  if c.kind='dm' then
    select * into o from app.conv_members where conv_id=p_conv and user_id<>v;
    if o.user_id is null or app.blocked(v,o.user_id) or o.state='declined' or not exists(select 1 from app.profiles where id=o.user_id and status='active') then raise exception 'cannot_message'; end if;
    if o.state='request' then -- until the request is accepted: three text messages at most
      if p_kind<>'text' then raise exception 'request_text_only'; end if;
      if (select count(*) from app.messages where conv_id=p_conv and sender_id=v)>=3 then raise exception 'request_pending'; end if;
    end if;
  elsif c.kind='community' then
    if app.group_role(c.group_id,v) is null then raise exception 'not_member'; end if;
    perform app.check_text(b);
  end if;
  insert into app.messages(conv_id,sender_id,kind,body,media,reply_to)
    values (p_conv,v,p_kind,b,p_media,(select id from app.messages where id=p_reply and conv_id=p_conv)) returning * into r;
  update app.conversations set last_id=r.id, last_at=r.created_at where id=p_conv;
  update app.conv_members set read_id=r.id, delivered_id=r.id, archived=false where conv_id=p_conv and user_id=v;
  j := app.msg_json(r);
  perform app.emit('conv:'||p_conv,'message',j);
  select count(*) into n from app.conv_members where conv_id=p_conv;
  if n<=50 then
    select name into nm from app.profiles where id=v;
    for u in select user_id, state, muted from app.conv_members where conv_id=p_conv and user_id<>v and state in ('active','request') loop
      perform app.emit('user:'||u.user_id,'conversation',jsonb_build_object('conv_id',p_conv));
      if u.state='request' and (select count(*) from app.messages where conv_id=p_conv)=1 then perform app.notify(u.user_id,'message_request',v,false,null,null,null,jsonb_build_object('conv_id',p_conv));
      elsif u.state='active' and not u.muted then perform app.push(u.user_id,'message',jsonb_build_object('name',nm,'conv_id',p_conv)); end if;
    end loop;
  end if;
  return j;
end $$;
create or replace function public.message_edit(p_id bigint, p_body text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); r app.messages;
begin
  if trim(p_body)='' or char_length(p_body)>2000 then raise exception 'empty'; end if;
  update app.messages set body=trim(p_body), edited_at=now() where id=p_id and sender_id=v and kind='text' and deleted_at is null and created_at>now()-interval '24 hours' returning * into r;
  if not found then raise exception 'too_late'; end if;
  perform app.member(r.conv_id,v);
  if (select kind from app.conversations where id=r.conv_id)='community' then perform app.check_text(p_body); end if;
  perform app.emit('conv:'||r.conv_id,'update',app.msg_json(r)); return app.msg_json(r);
end $$;
create or replace function public.message_delete(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); r app.messages; g bigint;
begin
  select c.group_id into g from app.messages m join app.conversations c on c.id=m.conv_id where m.id=p_id;
  update app.messages set deleted_at=now(), body='', media=null where id=p_id and deleted_at is null and (sender_id=v or coalesce(app.group_role(g,v) in ('owner','admin','moderator'),false)) returning * into r;
  if not found then raise exception 'forbidden'; end if;
  perform app.emit('conv:'||r.conv_id,'update',app.msg_json(r));
end $$;
create or replace function public.message_react(p_id bigint, p_emoji text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); r app.messages;
begin
  perform app.hit('react:'||v, 60, 60);
  select * into r from app.messages where id=p_id and deleted_at is null; if not found then raise exception 'not_found'; end if;
  perform app.member(r.conv_id,v);
  if p_emoji is null then delete from app.message_reactions where message_id=p_id and user_id=v;
  else
    if not p_emoji = any(array['❤️','😂','👍','😮','😢','🙏']) then raise exception 'bad_input'; end if;
    insert into app.message_reactions values (p_id,v,p_emoji) on conflict (message_id,user_id) do update set emoji=excluded.emoji;
  end if;
  perform app.emit('conv:'||r.conv_id,'update',app.msg_json(r));
end $$;
create or replace function public.conv_read(p_id uuid, p_upto bigint) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); m app.conv_members := app.member(p_id,v);
begin
  if m.state<>'active' or m.read_id>=p_upto then return; end if;
  update app.conv_members set read_id=p_upto, delivered_id=greatest(delivered_id,p_upto) where conv_id=p_id and user_id=v;
  if (select kind from app.conversations where id=p_id)='dm' then
    perform app.emit('conv:'||p_id,'receipt',jsonb_build_object('user',v,'delivered_id',p_upto,'read_id',case when coalesce(app.setting(v,'hide_read','false')::boolean,false) then 0 else p_upto end));
  end if;
end $$;
create or replace function public.conv_delivered(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); m app.conv_members := app.member(p_id,v); l bigint;
begin
  select last_id into l from app.conversations where id=p_id and kind='dm';
  if l is null or m.state<>'active' or m.delivered_id>=l then return; end if;
  update app.conv_members set delivered_id=l where conv_id=p_id and user_id=v;
  perform app.emit('conv:'||p_id,'receipt',jsonb_build_object('user',v,'delivered_id',l,'read_id',0));
end $$;
create or replace function public.messages_search(p_q text, p_conv uuid default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); q text := replace(replace(app.norm(p_q),'%',''),'_','\_');
begin
  if char_length(q)<2 then return '[]'; end if;
  return (select coalesce(jsonb_agg(app.msg_json(x.m) || jsonb_build_object('conv',app.conv_json(x.c,x.cm,v)) order by (x.m).id desc),'[]') from (
    select m, c, cm from app.conv_members cm join app.messages m on m.conv_id=cm.conv_id and m.id>cm.cleared_id join app.conversations c on c.id=m.conv_id
    where cm.user_id=v and cm.state='active' and (p_conv is null or cm.conv_id=p_conv) and m.deleted_at is null and app.norm(m.body) like '%'||q||'%' order by m.id desc limit 30) x);
end $$;

-- Who may listen to / speak on a realtime topic
create or replace function public.can_topic(t text, speak boolean) returns boolean language plpgsql stable security definer set search_path='' as $$
declare v uuid := auth.uid(); k text := split_part(t,':',1); i text := split_part(t,':',2);
begin
  if v is null then return false; end if;
  if k='user' then return not speak and i=v::text; end if;
  if k in ('conv','typing') and i ~ '^[0-9a-f-]{36}$' then
    return (k='typing' or not speak) and exists(select 1 from app.conv_members where conv_id=i::uuid and user_id=v and state in ('active','request'));
  end if;
  return false;
end $$;
create or replace function public.can_chat_file(n text, writing boolean) returns boolean language plpgsql stable security definer set search_path='' as $$
declare v uuid := auth.uid();
begin
  if v is null or n !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(webp|jpg|webm|m4a|ogg)$' then return false; end if;
  return exists(select 1 from app.conv_members m where m.conv_id=split_part(n,'/',1)::uuid and m.user_id=v and (m.state='active' or (m.state='request' and not writing)))
    and exists(select 1 from app.profiles where id=v and status='active' and (banned_until is null or banned_until<now()));
end $$;
create or replace function public.can_upload_media(n text) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
  return n ~ '^(p|c)/[0-9a-f-]{36}\.(webp|jpg)$'
    and exists(select 1 from app.profiles where id=auth.uid() and status='active' and (banned_until is null or banned_until<now()))
    and (select count(*) from storage.objects where owner_id=auth.uid()::text and created_at>now()-interval '1 day')<120;
end $$;
