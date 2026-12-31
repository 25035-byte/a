-- Posts, comments, feed, explore, search, anonymous questions
create or replace function app.group_role(g bigint, v uuid) returns text language sql stable security definer set search_path='' as $$
  select role from app.group_members where group_id=g and user_id=v and state='active'
$$;

create or replace function app.can_see(p app.posts, v uuid) returns boolean language sql stable security definer set search_path='' as $$
  select p.author_id = v or (
    p.status='visible' and (p.expires_at is null or p.expires_at > now())
    and (p.group_id is null or exists(select 1 from app.groups g where g.id=p.group_id and g.status='visible' and (not g.is_private or app.group_role(g.id,v) is not null)))
    -- Blocks and deactivation are not applied to anonymous posts: a post that vanished
    -- right after you blocked someone would tell you who wrote it.
    and (p.is_anon or (not app.blocked(p.author_id,v) and exists(select 1 from app.profiles a where a.id=p.author_id and a.status='active'))))
$$;

create or replace function app.can_comment(p app.posts, v uuid) returns boolean language sql stable security definer set search_path='' as $$
  select v is not null and (p.author_id=v or (
    (p.comment_policy='everyone' or (p.comment_policy='followers' and exists(select 1 from app.follows where follower=v and followee=p.author_id)))
    and (p.group_id is null or app.group_role(p.group_id,v) is not null)))
$$;

create or replace function app.poll_json(pid bigint, v uuid, mine boolean) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare k app.polls; voted int; closed boolean;
begin
  select * into k from app.polls where post_id=pid;
  if not found then return null; end if;
  select option into voted from app.poll_votes where post_id=pid and user_id=v;
  closed := k.ends_at < now();
  return jsonb_build_object('options',k.options,'ends_at',k.ends_at,'closed',closed,'voted',voted,
    'total',(select count(*) from app.poll_votes where post_id=pid),
    -- results stay hidden until you vote, so early votes do not steer later ones
    'counts',case when voted is not null or closed or mine then
      (select jsonb_agg((select count(*) from app.poll_votes pv where pv.post_id=pid and pv.option=i-1) order by i) from generate_series(1,array_length(k.options,1)) i) end);
end $$;

create or replace function app.post_json(p app.posts, v uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'id',p.id,'kind',p.kind,'anon',p.is_anon,
    'author',case when p.is_anon then null else app.mini_id(p.author_id) end,
    'mine',coalesce(p.author_id=v,false),
    'body',p.body,'images',p.images,'tags',p.tags,'ask_body',p.ask_body,
    'group',(select jsonb_build_object('id',g.id,'slug',g.slug,'name',g.name,'name_fr',g.name_fr,'private',g.is_private) from app.groups g where g.id=p.group_id),
    'question',(select jsonb_build_object('id',q.id,'ar',q.ar,'fr',q.fr) from app.questions q where q.id=p.question_id),
    'poll',app.poll_json(p.id,v,coalesce(p.author_id=v,false)),
    'likes',p.likes,'comments',p.comments,'reposts',p.reposts,
    'liked',exists(select 1 from app.post_likes where post_id=p.id and user_id=v),
    'reposted',exists(select 1 from app.reposts where post_id=p.id and user_id=v),
    'saved',exists(select 1 from app.saves where post_id=p.id and user_id=v),
    'comment_policy',p.comment_policy,'can_comment',app.can_comment(p,v),
    'pinned',p.pinned_at is not null,'expires_at',p.expires_at,'removed',p.status='removed',
    'can_moderate',p.group_id is not null and coalesce(app.group_role(p.group_id,v) in ('owner','admin','moderator'),false),
    'created_at',p.created_at,'edited_at',p.edited_at)
$$;

create or replace function app.extract_tags(t text) returns text[] language sql immutable set search_path='' as $$
  select coalesce(array(select distinct left(lower(x[1]),40) from regexp_matches(t,'#([[:alnum:]_\u0600-\u06FF]{2,40})','g') x limit 8),'{}')
$$;

create or replace function app.auto_report(kind text, id text, snap jsonb) returns void language sql security definer set search_path='' as $$
  insert into app.reports(reporter_id,target_type,target_id,reason,details,snapshot) values (null,kind,id,'auto','',snap)
$$;

create or replace function app.today_question() returns app.questions language sql stable security definer set search_path='' as $$
  -- a question scheduled for today wins; otherwise the bank rotates by date
  select * from (
    (select q.* from app.questions q where q.day=current_date limit 1)
    union all
    (select q.* from app.questions q where q.day is null order by q.id
      offset (current_date - date '2026-01-01') % greatest(1,(select count(*) from app.questions where day is null)) limit 1)
  ) x limit 1
$$;

create or replace function public.create_post(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); r app.posts; b text := trim(coalesce(p->>'body','')); k text := coalesce(p->>'kind','post');
  anon boolean := coalesce((p->>'anon')::boolean,false); imgs jsonb := coalesce(p->'images','[]'); g bigint := (p->>'group_id')::bigint;
  a app.asks; q bigint; flagged boolean; opts text[]; i jsonb; pol text := coalesce(p->>'comment_policy','everyone');
begin
  perform app.hit('post:'||v, 12, 600); perform app.hit('postday:'||v, 80, 86400);
  if k not in ('post','confession','story','question','ask') then raise exception 'bad_input'; end if;
  if k='confession' then anon := true; end if;
  if char_length(b)>1500 then raise exception 'too_long'; end if;
  if jsonb_array_length(imgs)>4 then raise exception 'bad_input'; end if;
  for i in select * from jsonb_array_elements(imgs) loop
    if coalesce(i->>'path','') !~ '^p/[0-9a-f-]{36}\.(webp|jpg)$' or not exists(select 1 from storage.objects o where o.bucket_id='media' and o.name=i->>'path' and o.owner_id=v::text) then raise exception 'bad_input'; end if;
  end loop;
  select array_agg(trim(x)) into opts from jsonb_array_elements_text(coalesce(p->'poll'->'options','[]')) x where trim(x)<>'';
  if b='' and jsonb_array_length(imgs)=0 then raise exception 'empty'; end if;
  if opts is not null and (array_length(opts,1) not between 2 and 5 or exists(select 1 from unnest(opts) o where char_length(o)>60)) then raise exception 'bad_input'; end if;
  flagged := app.check_text(b || ' ' || coalesce(array_to_string(opts,' '),''));
  if b<>'' and exists(select 1 from app.posts where author_id=v and body=b and created_at>now()-interval '10 minutes') then raise exception 'duplicate'; end if;
  if g is not null then
    if not exists(select 1 from app.groups where id=g and status='visible') or app.group_role(g,v) is null then raise exception 'not_member'; end if;
  end if;
  if k='question' then q := (app.today_question()).id; end if;
  if k='ask' then
    select * into a from app.asks where id=(p->>'ask_id')::bigint and user_id=v and answered_at is null;
    if not found then raise exception 'not_found'; end if;
    anon := false; update app.asks set answered_at=now() where id=a.id;
  end if;
  -- "followers only" on an anonymous post would reveal its author by elimination
  if anon and pol='followers' then pol := 'everyone'; end if;
  insert into app.posts(author_id,is_anon,kind,body,images,tags,group_id,question_id,ask_id,ask_body,comment_policy,expires_at)
  values (v,anon,k,b,(select coalesce(jsonb_agg(jsonb_build_object('path',x->>'path','w',(x->>'w')::int,'h',(x->>'h')::int)),'[]') from jsonb_array_elements(imgs) x),
    app.extract_tags(b),g,q,a.id,a.body,pol,case when k='story' then now()+interval '24 hours' end) returning * into r;
  if opts is not null then
    insert into app.polls(post_id,options,ends_at) values (r.id,opts,now()+make_interval(hours => least(168,greatest(1,coalesce((p->'poll'->>'hours')::int,24)))));
  end if;
  if flagged then perform app.auto_report('post',r.id::text,jsonb_build_object('body',b)); end if;
  perform app.notify_mentions(b,v,anon,r.id,null);
  if a.sender_id is not null then perform app.notify(a.sender_id,'answer',v,false,r.id); end if;
  return app.post_json(r,v);
end $$;

create or replace function public.edit_post(p_id bigint, p_body text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); r app.posts;
begin
  if app.check_text(p_body) then perform app.auto_report('post',p_id::text,jsonb_build_object('body',p_body)); end if;
  if char_length(trim(p_body))>1500 then raise exception 'too_long'; end if;
  if trim(p_body)='' and exists(select 1 from app.posts where id=p_id and images='[]') then raise exception 'empty'; end if;
  update app.posts set body=trim(p_body), tags=app.extract_tags(p_body), edited_at=now() where id=p_id and author_id=v and status='visible' returning * into r;
  if not found then raise exception 'not_found'; end if;
  return app.post_json(r,v);
end $$;
create or replace function public.delete_post(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts;
begin
  select * into p from app.posts where id=p_id;
  if p.author_id=v then delete from app.posts where id=p_id;
  elsif p.group_id is not null and app.group_role(p.group_id,v) in ('owner','admin','moderator') then
    update app.posts set status='removed', pinned_at=null where id=p_id;
    perform app.notify(p.author_id,'admin',null,false,null,null,p.group_id,'{"code":"group_removed_post"}');
  else raise exception 'forbidden'; end if;
end $$;

create or replace function public.get_post(p_id bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := auth.uid(); p app.posts;
begin
  select * into p from app.posts where id=p_id;
  if not found or not app.can_see(p,v) then raise exception 'not_found'; end if;
  return app.post_json(p,v);
end $$;

create or replace function app.seen_post(p_id bigint, v uuid) returns app.posts language plpgsql stable security definer set search_path='' as $$
declare p app.posts;
begin
  select * into p from app.posts where id=p_id;
  if not found or not app.can_see(p,v) then raise exception 'not_found'; end if;
  return p;
end $$;

create or replace function public.like_post(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts := app.seen_post(p_id,v);
begin
  perform app.hit('like:'||v, 120, 60);
  if p_on then
    insert into app.post_likes(post_id,user_id) values (p_id,v) on conflict do nothing;
    if found then
      perform app.notify(p.author_id,'like',v,false,p_id);
      if not p.is_anon then perform app.reward(p.author_id,v,'like',1); end if; -- a reputation change must not expose an anonymous author
    end if;
  else delete from app.post_likes where post_id=p_id and user_id=v; end if;
end $$;
create or replace function public.repost(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts := app.seen_post(p_id,v);
begin
  perform app.hit('repost:'||v, 40, 600);
  if p_on then
    if p.expires_at is not null or exists(select 1 from app.groups where id=p.group_id and is_private) then raise exception 'not_allowed'; end if;
    insert into app.reposts(post_id,user_id) values (p_id,v) on conflict do nothing;
    if found then perform app.notify(p.author_id,'repost',v,false,p_id); end if;
  else delete from app.reposts where post_id=p_id and user_id=v; end if;
end $$;
create or replace function public.save_post(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts := app.seen_post(p_id,v);
begin
  if p_on then insert into app.saves(post_id,user_id) values (p_id,v) on conflict do nothing;
  else delete from app.saves where post_id=p_id and user_id=v; end if;
end $$;
create or replace function public.vote(p_id bigint, p_option int) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts := app.seen_post(p_id,v);
begin
  if not exists(select 1 from app.polls where post_id=p_id and ends_at>now() and p_option between 0 and array_length(options,1)-1) then raise exception 'poll_closed'; end if;
  insert into app.poll_votes values (p_id,v,p_option) on conflict do nothing;
  return app.poll_json(p_id,v,p.author_id=v);
end $$;

-- Feed ------------------------------------------------------------------------
-- p: {mode, ref, q, limit, cursor}. Chronological modes page on id; ranked modes page on
-- (score,id) computed at a fixed "at" instant so the order cannot shift between pages.
create or replace function public.feed(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); m text := coalesce(p->>'mode','foryou'); lim int := least(20,coalesce((p->>'limit')::int,12));
  c jsonb := case when jsonb_typeof(p->'cursor')='object' then p->'cursor' end; before bigint := coalesce((c->>'id')::bigint,9223372036854775807);
  at timestamptz := coalesce((c->>'at')::timestamptz, now()); s0 float8 := coalesce((c->>'s')::float8,'Infinity');
  ts timestamptz := coalesce((c->>'t')::timestamptz,'infinity');
  res jsonb; nxt jsonb; u uuid; g app.groups; ints text[]; qn text; pers boolean;
begin
  if m in ('foryou','trending') then
    select interests, coalesce((settings->>'suggest')::boolean,true) into ints, pers from app.profiles where id=v;
    pers := pers and m='foryou';
    with cand as (
      select x.* from app.posts x where x.status='visible' and x.created_at <= at and x.expires_at is null
        and x.created_at > at - case when m='trending' then interval '7 days' else interval '45 days' end
      order by x.id desc limit 600),
    scored as (
      select x.id, round(((1 + x.likes*2 + x.comments*3 + x.reposts*4
        + case when pers and not x.is_anon and exists(select 1 from app.follows f where f.follower=v and f.followee=x.author_id) then 8 else 0 end
        + case when pers and x.group_id is not null and exists(select 1 from app.groups gg where gg.id=x.group_id and gg.category=any(ints)) then 4 else 0 end
        + case when pers and x.tags && ints then 4 else 0 end)
        / power(greatest(extract(epoch from at-x.created_at)/3600,0)+2, case when m='trending' then 0.9 else 1.3 end))::numeric,9)::float8 s
      from cand x where app.can_see(x::app.posts, v)),
    page as (select * from scored where (s,id) < (s0,before) order by s desc, id desc limit lim)
    select jsonb_agg(app.post_json(po,v) order by page.s desc, page.id desc),
      case when count(*)=lim then (select jsonb_build_object('s',s,'id',id,'at',at) from page order by s, id limit 1) end
    into res, nxt from page join app.posts po on po.id=page.id;
  elsif m='following' then
    with ev as (
      (select x.id, x.created_at t, null::uuid by_id from app.posts x where not x.is_anon and x.created_at<ts and x.expires_at is null
        and (x.author_id=v or x.author_id in (select followee from app.follows where follower=v)) order by x.id desc limit 40)
      union all
      (select r.post_id, r.created_at, r.user_id from app.reposts r where r.created_at<ts and r.user_id in (select followee from app.follows where follower=v) order by r.created_at desc limit 40)),
    page as (select ev.* from ev join app.posts x on x.id=ev.id where app.can_see(x,v) order by t desc limit lim)
    select jsonb_agg(app.post_json(po,v) || jsonb_build_object('reposted_by',case when by_id is null then null else app.mini_id(by_id) end) order by t desc),
      case when count(*)=lim then jsonb_build_object('t',min(t)) end into res, nxt from page join app.posts po on po.id=page.id;
  elsif m='saved' then
    with page as (select s.post_id id, s.created_at t from app.saves s join app.posts x on x.id=s.post_id where s.user_id=v and s.created_at<ts and app.can_see(x,v) order by s.created_at desc limit lim)
    select jsonb_agg(app.post_json(po,v) order by t desc), case when count(*)=lim then jsonb_build_object('t',min(t)) end into res,nxt from page join app.posts po on po.id=page.id;
  elsif m='user' then
    select id into u from app.profiles where username=lower(p->>'ref') and status='active';
    if u is null then raise exception 'not_found'; end if;
    with ev as (
      (select x.id, x.created_at t, null::uuid by_id from app.posts x where x.author_id=u and not x.is_anon and x.expires_at is null and x.created_at<ts order by x.id desc limit 40)
      union all (select r.post_id, r.created_at, r.user_id from app.reposts r where r.user_id=u and r.created_at<ts order by r.created_at desc limit 40)),
    page as (select ev.* from ev join app.posts x on x.id=ev.id where app.can_see(x,v) order by t desc limit lim)
    select jsonb_agg(app.post_json(po,v) || jsonb_build_object('reposted_by',case when by_id is null then null else app.mini_id(by_id) end) order by t desc),
      case when count(*)=lim then jsonb_build_object('t',min(t)) end into res, nxt from page join app.posts po on po.id=page.id;
  else
    if m='group' then
      select * into g from app.groups where slug=p->>'ref' and status='visible';
      if g.id is null or (g.is_private and app.group_role(g.id,v) is null) then raise exception 'not_member'; end if;
    elsif m='media' then select id into u from app.profiles where username=lower(p->>'ref') and status='active';
    elsif m='search' then qn := app.norm(p->>'q'); if char_length(qn)<2 then return jsonb_build_object('items','[]'::jsonb); end if;
    end if;
    with page as (
      select x.* from app.posts x where x.id<before and app.can_see(x,v)
        and (m='story' or x.expires_at is null or m='mine_anon')
        and case m
          when 'latest' then true
          when 'confession' then x.kind='confession'
          when 'story' then x.kind='story' and x.expires_at>now()
          when 'question' then x.question_id=(p->>'ref')::bigint
          when 'group' then x.group_id=g.id
          when 'tag' then x.tags @> array[lower(p->>'ref')]
          when 'media' then x.author_id=u and not x.is_anon and x.images<>'[]'
          when 'mine_anon' then x.author_id=v and (x.is_anon or x.expires_at is not null)
          when 'search' then x.norm like '%'||replace(replace(qn,'%',''),'_','\_')||'%'
          else false end
      order by x.id desc limit lim)
    select jsonb_agg(app.post_json(page::app.posts,v) order by page.id desc), case when count(*)=lim then jsonb_build_object('id',min(page.id)) end into res,nxt from page;
  end if;
  return jsonb_build_object('items',coalesce(res,'[]'),'next',nxt);
end $$;

create or replace function public.group_pinned(p_slug text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me();
begin
  return (select coalesce(jsonb_agg(app.post_json(x,v) order by x.pinned_at desc),'[]') from app.posts x join app.groups g on g.id=x.group_id
    where g.slug=p_slug and x.pinned_at is not null and app.can_see(x,v));
end $$;

-- Comments --------------------------------------------------------------------
create or replace function app.comment_json(c app.comments, v uuid) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',c.id,'post_id',c.post_id,'parent_id',c.parent_id,'anon',c.is_anon,
    'gone',c.status<>'visible','body',case when c.status='visible' then c.body else '' end,
    'author',case when c.is_anon or c.status<>'visible' then null else app.mini_id(c.author_id) end,
    'op',c.author_id=(select author_id from app.posts where id=c.post_id) and c.is_anon=(select is_anon from app.posts where id=c.post_id),
    'mine',coalesce(c.author_id=v,false),'likes',c.likes,'replies',c.replies,'helpful',c.helpful,
    'liked',exists(select 1 from app.comment_likes where comment_id=c.id and user_id=v),
    'created_at',c.created_at,'edited_at',c.edited_at)
$$;
create or replace function public.comments_list(p_post bigint, p_parent bigint default null, p_after bigint default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := auth.uid(); p app.posts := app.seen_post(p_post,v);
begin
  return (select coalesce(jsonb_agg(app.comment_json(x,v) order by x.id),'[]') from (
    select c.* from app.comments c where c.post_id=p_post and c.parent_id is not distinct from p_parent and c.id>p_after
      and (c.is_anon or v is null or not app.blocked(c.author_id,v)) order by c.id limit 20) x);
end $$;
create or replace function public.add_comment(p_post bigint, p_body text, p_parent bigint default null, p_anon boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); p app.posts := app.seen_post(p_post,v); c app.comments; par app.comments; anon boolean := p_anon;
begin
  perform app.hit('comment:'||v, 20, 120);
  if not app.can_comment(p,v) then raise exception 'comments_closed'; end if;
  if trim(coalesce(p_body,''))='' then raise exception 'empty'; end if;
  if char_length(trim(p_body))>800 then raise exception 'too_long'; end if;
  if p_parent is not null then
    select * into par from app.comments where id=p_parent and post_id=p_post and status='visible';
    if not found then raise exception 'not_found'; end if;
  end if;
  -- the author of an anonymous post always answers under it anonymously
  if p.is_anon and p.author_id=v then anon := true; end if;
  insert into app.comments(post_id,parent_id,author_id,is_anon,body) values (p_post,p_parent,v,anon,trim(p_body)) returning * into c;
  if app.check_text(p_body) then perform app.auto_report('comment',c.id::text,jsonb_build_object('body',p_body)); end if;
  if par.id is not null then perform app.notify(par.author_id,'reply',v,anon,p_post,c.id); end if;
  if par.author_id is distinct from p.author_id then perform app.notify(p.author_id,'comment',v,anon,p_post,c.id); end if;
  perform app.notify_mentions(p_body,v,anon,p_post,c.id);
  return app.comment_json(c,v);
end $$;
create or replace function public.edit_comment(p_id bigint, p_body text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); c app.comments;
begin
  if app.check_text(p_body) then perform app.auto_report('comment',p_id::text,jsonb_build_object('body',p_body)); end if;
  if trim(p_body)='' then raise exception 'empty'; end if;
  update app.comments set body=trim(p_body), edited_at=now() where id=p_id and author_id=v and status='visible' returning * into c;
  if not found then raise exception 'not_found'; end if;
  return app.comment_json(c,v);
end $$;
create or replace function app.drop_comment(p_id bigint, st text) returns void language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from app.comments where parent_id=p_id) then update app.comments set status=st, body='' where id=p_id;
  else delete from app.comments where id=p_id; end if;
end $$;
create or replace function public.delete_comment(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); c app.comments; p app.posts;
begin
  select * into c from app.comments where id=p_id; select * into p from app.posts where id=c.post_id;
  if c.id is null then raise exception 'not_found'; end if;
  if v in (c.author_id, p.author_id) or coalesce(app.group_role(p.group_id,v) in ('owner','admin','moderator'),false) then perform app.drop_comment(p_id,'deleted');
  else raise exception 'forbidden'; end if;
end $$;
create or replace function public.like_comment(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); c app.comments; p app.posts;
begin
  perform app.hit('like:'||v, 120, 60);
  select * into c from app.comments where id=p_id and status='visible'; if not found then raise exception 'not_found'; end if;
  p := app.seen_post(c.post_id,v);
  if p_on then
    insert into app.comment_likes values (p_id,v) on conflict do nothing;
    if found then
      perform app.notify(c.author_id,'like',v,false,c.post_id,p_id);
      if not c.is_anon then perform app.reward(c.author_id,v,'like',1); end if;
    end if;
  else delete from app.comment_likes where comment_id=p_id and user_id=v; end if;
end $$;
create or replace function public.mark_helpful(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); c app.comments;
begin
  update app.comments x set helpful=p_on from app.posts p where x.id=p_id and p.id=x.post_id and p.author_id=v and x.author_id<>v and x.status='visible' returning x.* into c;
  if not found then raise exception 'forbidden'; end if;
  if p_on and not c.is_anon then perform app.reward(c.author_id,v,'helpful',5); perform app.notify(c.author_id,'helpful',v,(select is_anon from app.posts where id=c.post_id),c.post_id,c.id); end if;
end $$;
create or replace function public.user_replies(p_username text, p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); u uuid;
begin
  select id into u from app.profiles where username=lower(p_username) and status='active';
  if u is null or app.blocked(u,v) then raise exception 'not_found'; end if;
  return (select coalesce(jsonb_agg(app.comment_json(x.c,v) || jsonb_build_object('post_body',left((x.p).body,120),'post_author',case when (x.p).is_anon then null else (select name from app.profiles where id=(x.p).author_id) end) order by (x.c).id desc),'[]')
    from (select c, p from app.comments c join app.posts p on p.id=c.post_id where c.author_id=u and not c.is_anon and c.status='visible'
      and c.id<coalesce(p_before,9223372036854775807) and app.can_see(p,v) order by c.id desc limit 20) x);
end $$;

-- Explore & search --------------------------------------------------------------
create or replace function public.trending_tags(p_limit int default 10) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('tag',tag,'count',n) order by n desc, tag),'[]') from (
    select tag, count(distinct author_id) n from app.posts p, unnest(p.tags) tag
    where p.created_at>now()-interval '7 days' and p.status='visible'
      and not exists(select 1 from app.groups g where g.id=p.group_id and g.is_private)
      and app.me() is not null
    group by tag order by n desc, tag limit least(p_limit,30)) t
$$;
create or replace function public.suggested_people(p_limit int default 8) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); ints text[]; pers boolean;
begin
  select interests, coalesce((settings->>'suggest')::boolean,true) into ints, pers from app.profiles where id=v;
  return (select coalesce(jsonb_agg(app.mini(x::app.profiles) || jsonb_build_object('bio',x.bio,'followers',x.followers)),'[]') from (
    select p.* from app.profiles p where p.id<>v and p.status='active' and (p.banned_until is null or p.banned_until<now()) and not p.is_minor
      and coalesce((p.settings->>'suggest')::boolean,true) and coalesce(p.settings->>'follow','everyone')='everyone'
      and not app.blocked(p.id,v) and not exists(select 1 from app.follows where follower=v and followee=p.id)
      and p.last_seen_at>now()-interval '60 days'
    order by (case when pers then (select count(*) from unnest(p.interests) i where i=any(ints)) else 0 end)*3 + ln(p.followers+1) + app.level(p.reputation) desc, p.created_at desc
    limit least(p_limit,20)) x);
end $$;
create or replace function public.daily_question() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); q app.questions := app.today_question();
begin
  if q.id is null then return null; end if;
  return jsonb_build_object('id',q.id,'ar',q.ar,'fr',q.fr,
    'answers',(select count(*) from app.posts where question_id=q.id and status='visible' and created_at>=current_date),
    'answered',exists(select 1 from app.posts where question_id=q.id and author_id=v and created_at>=current_date));
end $$;
create or replace function public.search_people(p_q text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); q text := replace(replace(app.norm(ltrim(p_q,'@')),'%',''),'_','\_');
begin
  if char_length(q)<2 then return '[]'; end if;
  return (select coalesce(jsonb_agg(app.mini(x::app.profiles)||jsonb_build_object('bio',x.bio,'followed',exists(select 1 from app.follows where follower=v and followee=x.id))),'[]') from (
    select p.* from app.profiles p where p.norm like '%'||q||'%' and p.status='active' and p.id<>v and not app.blocked(p.id,v)
    order by (p.norm like q||'%') desc, p.followers desc limit 20) x);
end $$;

-- Anonymous question box ----------------------------------------------------------
create or replace function public.ask_profile(p_username text) returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('username',username,'name',name,'avatar',avatar,'frame',frame,'accent',accent,'bio',bio,'level',app.level(reputation),
    'open',coalesce((settings->>'inbox')::boolean,false) and coalesce(banned_until<now(),true),'is_me',coalesce(id=auth.uid(),false))
  from app.profiles where username=lower(p_username) and status='active'
$$;
create or replace function public.ask_send(p_username text, p_body text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := auth.uid(); t app.profiles; b text := trim(coalesce(p_body,'')); fl boolean; h text := app.ip_hash();
begin
  if v is not null then v := app.me(); end if;
  perform app.hit('ask:'||h, 15, 3600);
  select * into t from app.profiles where username=lower(p_username) and status='active';
  if not found or not coalesce((t.settings->>'inbox')::boolean,false) then raise exception 'inbox_closed'; end if;
  perform app.hit('asked:'||t.id||h, 5, 3600);
  if t.id=v then raise exception 'not_allowed'; end if;
  if char_length(b) not between 2 and 400 then raise exception 'too_long'; end if;
  fl := app.check_text(b,true);
  -- a blocked sender is dropped silently: an error would confirm the block
  if v is not null and (app.blocked(t.id,v) or exists(select 1 from app.ask_mutes where user_id=t.id and sender_id=v)) then return; end if;
  if fl and coalesce((t.settings->>'inbox_filter')::boolean,true) is false then fl := false; end if;
  insert into app.asks(user_id,body,sender_id,sender_hash,flagged) values (t.id,b,v,h,fl);
  if not fl then perform app.notify(t.id,'ask',null,true); end if;
end $$;
create or replace function public.asks_list(p_before bigint default null) returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'body',body,'answered',answered_at is not null,'flagged',flagged,'created_at',created_at) order by id desc),'[]')
  from (select * from app.asks where user_id=app.me() and answered_at is null and id<coalesce(p_before,9223372036854775807) order by id desc limit 30) x
$$;
create or replace function public.ask_delete(p_id bigint) returns void language sql security definer set search_path='' as $$ delete from app.asks where id=p_id and user_id=app.me() $$;
-- Stops further questions from the same sender without telling you who it is.
create or replace function public.ask_block(p_id bigint) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); a app.asks;
begin
  select * into a from app.asks where id=p_id and user_id=v; if not found then raise exception 'not_found'; end if;
  insert into app.rate_limits(key,started,hits) values ('asked:'||v||a.sender_hash, now()+interval '1 day', 9999) on conflict (key) do update set hits=9999, started=now()+interval '1 day';
  if a.sender_id is not null then insert into app.ask_mutes values (v,a.sender_id) on conflict do nothing; end if;
  delete from app.asks where id=p_id;
end $$;
create table app.ask_mutes (user_id uuid references app.profiles(id) on delete cascade, sender_id uuid references app.profiles(id) on delete cascade, primary key(user_id,sender_id));
create index ask_mutes_sender on app.ask_mutes(sender_id);
alter table app.ask_mutes enable row level security;

-- Reports -------------------------------------------------------------------------
create or replace function public.report(p_type text, p_id text, p_reason text, p_details text default '') returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); snap jsonb; msg app.messages;
begin
  perform app.hit('report:'||v, 20, 3600);
  if p_reason not in ('harassment','blackmail','personal_info','hate','sexual','minor','spam','impersonation','violence','self_harm','other') then raise exception 'bad_input'; end if;
  if p_type='post' then snap := (select jsonb_build_object('body',body,'images',images,'anon',is_anon) from app.posts where id=p_id::bigint);
  elsif p_type='comment' then snap := (select jsonb_build_object('body',body,'post_id',post_id,'anon',is_anon) from app.comments where id=p_id::bigint);
  elsif p_type='user' then snap := (select jsonb_build_object('username',username,'name',name,'bio',bio) from app.profiles where id=p_id::uuid);
  elsif p_type='group' then snap := (select jsonb_build_object('name',name,'slug',slug,'description',description) from app.groups where id=p_id::bigint);
  elsif p_type='ask' then snap := (select jsonb_build_object('body',body) from app.asks where id=p_id::bigint and user_id=v);
  elsif p_type='message' then
    select * into msg from app.messages m where m.id=p_id::bigint and exists(select 1 from app.conv_members where conv_id=m.conv_id and user_id=v);
    -- staff only ever see the reported message, never the conversation
    snap := case when msg.id is not null then jsonb_build_object('body',msg.body,'kind',msg.kind,'media',msg.media,'sender',(select username from app.profiles where id=msg.sender_id)) end;
  end if;
  if snap is null then raise exception 'not_found'; end if;
  insert into app.reports(reporter_id,target_type,target_id,reason,details,snapshot) values (v,p_type,p_id,p_reason,left(coalesce(p_details,''),500),snap) on conflict do nothing;
end $$;
