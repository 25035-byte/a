-- Additive migration. No existing profile, recovery material, post or preference is deleted.
alter table app.profiles add column gender text check (gender in ('male','female'));
alter table app.profiles add column verified_at timestamptz;
alter table app.profiles add column verified_until timestamptz;
alter table app.profiles add column verification_requested_at timestamptz;
alter table app.profiles add column verification_reviewed_at timestamptz;
alter table app.profiles add constraint profile_verification_expiry check (verified_until is null or verified_at is not null);

create or replace function public.svc_register(p_id uuid, p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare minor boolean := (p->>'age')='13-17';
begin
  if not public.username_available(p->>'username') then raise exception 'username_taken'; end if;
  insert into app.profiles(id,username,name,avatar,lang,interests,is_minor,recovery_hash,gender,settings)
  values (p_id, lower(p->>'username'), app.clean_name(p->>'name'), case when p->>'avatar' ~ '^v1(-[0-9]{1,2}){5}$' then left(p->>'avatar',40) else 'v1-0-0-0-0-0' end,
    case when p->>'lang'='fr' then 'fr' else 'ar' end,
    array(select left(x,20) from jsonb_array_elements_text(coalesce(p->'interests','[]')) x limit 10), minor, p->>'recovery_hash', case when p->>'gender' in ('male','female') then p->>'gender' end,
    case when minor then '{"dm":"following","inbox":false,"hide_online":true}'::jsonb else '{"dm":"everyone","inbox":true}'::jsonb end);
end $$;

create or replace function public.my_gender() returns text language sql stable security definer set search_path='' as $$
  select gender from app.profiles where id=app.me()
$$;
create or replace function public.set_gender(p_gender text) returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  if p_gender is null or p_gender not in ('male','female') then raise exception 'bad_input'; end if;
  perform app.hit('gender:'||v, 10, 86400);
  update app.profiles set gender=p_gender where id=v;
end $$;

create or replace function public.admin_membership(p_user uuid,p_action text,p_days int default null) returns void language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(true);
begin
  if a=p_user or not exists(select 1 from app.profiles where id=p_user) then raise exception 'forbidden'; end if;
  if p_days is not null and p_days not between 1 and 3650 then raise exception 'bad_input'; end if;
  case p_action
    when 'verify' then update app.profiles set verified_at=now(),verification_reviewed_at=now(),verified_until=case when p_days is null then null else now()+make_interval(days=>p_days) end where id=p_user;
    when 'unverify' then update app.profiles set verified_at=null,verified_until=null,verification_reviewed_at=now() where id=p_user;
    when 'decline_verification' then update app.profiles set verification_reviewed_at=now() where id=p_user and verification_requested_at is not null;
    when 'plus' then update app.profiles set premium_until=case when p_days is null then 'infinity'::timestamptz else now()+make_interval(days=>p_days) end where id=p_user;
    when 'extend' then if p_days is null then raise exception 'bad_input'; end if;
      update app.profiles set premium_until=greatest(coalesce(premium_until,now()),now())+make_interval(days=>p_days) where id=p_user;
    when 'cancel' then update app.profiles set premium_until=null where id=p_user;
    else raise exception 'bad_input';
  end case;
  perform app.log(a,'membership_'||p_action,'user',p_user::text,jsonb_build_object('days',p_days));
end $$;
revoke all on function public.my_gender(),public.set_gender(text),public.admin_membership(uuid,text,int) from public,anon,authenticated;
grant execute on function public.my_gender(),public.set_gender(text),public.admin_membership(uuid,text,int) to authenticated;

create or replace function app.mini(p app.profiles) returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',p.id,'username',p.username,'name',p.name,'avatar',case when p.avatar like 'v2-%' and not coalesce(p.premium_until>now(),false) then 'v1-0-0-0-0-0' else p.avatar end,'frame',case when p.frame like 'plus-%' and not coalesce(p.premium_until>now(),false) then 'none' else p.frame end,
    'level',app.level(p.reputation),'staff',p.role<>'user','premium',coalesce(p.premium_until>now(),false),'verified',p.verified_at is not null and (p.verified_until is null or p.verified_until>now()))
$$;

create or replace function public.me_get() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := app.me(); p app.profiles;
begin
  select * into p from app.profiles where id=v;
  return app.mini(p) || jsonb_build_object('bio',p.bio,'cover',case when p.cover like 'x-%' and not coalesce(p.premium_until>now(),false) then 'p-0-0' else p.cover end,'accent',case when p.accent like 'plus-%' and not coalesce(p.premium_until>now(),false) then 'nila' else p.accent end,'lang',p.lang,'role',p.role,'interests',p.interests,
    'minor',p.is_minor,'settings',p.settings,'followers',p.followers,'following',p.following,'posts',p.posts,'created_at',p.created_at,
    'reputation',p.reputation,
    'flags',(select coalesce(jsonb_object_agg(key,enabled),'{}') from app.flags));
end $$;

create or replace function public.get_profile(p_username text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v uuid := auth.uid(); p app.profiles;
begin
  select * into p from app.profiles where username=lower(p_username) and status='active';
  if not found or exists(select 1 from app.blocks where blocker=p.id and blocked=v) then raise exception 'not_found'; end if;
  return app.mini(p) || jsonb_build_object('bio',p.bio,'cover',case when p.cover like 'x-%' and not coalesce(p.premium_until>now(),false) then 'p-0-0' else p.cover end,'accent',case when p.accent like 'plus-%' and not coalesce(p.premium_until>now(),false) then 'nila' else p.accent end,'interests',p.interests,'created_at',p.created_at,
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

create or replace function public.update_profile(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); prem boolean;
begin
  perform app.hit('profile:'||v, 30, 3600);
  select premium_until>now() into prem from app.profiles where id=v;
  if not coalesce(prem,false) and (p->>'avatar' like 'v2-%' or p->>'frame' like 'plus-%' or p->>'cover' like 'x-%' or p->>'accent' like 'plus-%') then raise exception 'premium_only'; end if;
  if p->>'frame' like 'plus-%' and p->>'frame' !~ '^plus-(0[1-9]|1[0-5])$' then raise exception 'bad_input'; end if;
  if p->>'accent' like 'plus-%' and p->>'accent' !~ '^plus-(0[1-9]|1[0-2])$' then raise exception 'bad_input'; end if;
  if p ? 'bio' then
    if char_length(p->>'bio')>200 then raise exception 'too_long'; end if;
    perform app.check_text(p->>'bio');
  end if;
  if p->>'frame' in ('gold','woven','stars') and app.flag('premium') and not coalesce(prem,false) then raise exception 'premium_only'; end if;
  if p ? 'cover' and (p->>'cover') !~ '^(p-[0-9]{1,2}-[0-9]{1,2}|x-([0-9]|1[0-4])-[0-8]|c/[0-9a-f-]{36}\.(webp|jpg))$' then raise exception 'bad_input'; end if;
  if p ? 'avatar' and (p->>'avatar') !~ '^(v1(-[0-9]{1,2}){5}|v2-([0-9]|[12][0-9])-[0-9]-[0-5]-[0-4]-[0-7])$' then raise exception 'bad_input'; end if;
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

-- Extra story backgrounds are limited to signed, entitled stories. Anonymous stories never reveal subscription.
alter table app.posts drop constraint posts_bg_check;
alter table app.posts add constraint posts_bg_check check (bg between 0 and 11);
create or replace function public.story_create(p jsonb) returns bigint language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); i bigint; b text := trim(coalesce(p->>'body',''));
begin
  if char_length(b) > 300 then raise exception 'too_long'; end if;
  if jsonb_array_length(coalesce(p->'images','[]')) > 1 then raise exception 'bad_input'; end if;
  if (select count(*) from app.posts where author_id=v and expires_at>now()) >= 20 then raise exception 'rate_limited'; end if;
  if coalesce((p->>'bg')::int,0)>5 and (coalesce((p->>'anon')::boolean,false) or not exists(select 1 from app.profiles where id=v and premium_until>now())) then raise exception 'premium_only'; end if;
  i := (public.create_post(jsonb_build_object('kind','story','body',b,'images',coalesce(p->'images','[]'),'anon',coalesce((p->>'anon')::boolean,false)))->>'id')::bigint;
  update app.posts set bg = least(11,greatest(0,coalesce((p->>'bg')::int,0))) where id=i;
  return i;
end $$;

create or replace function public.admin_config() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform app.staff();
  return jsonb_build_object('words',(select coalesce(jsonb_agg(jsonb_build_object('word',word,'action',action) order by created_at desc),'[]') from app.banned_words),
    'flags',(select jsonb_object_agg(key,enabled) from app.flags),
    'ads',(select coalesce(jsonb_agg(to_jsonb(x) order by id desc),'[]') from app.ads x));
end $$;

-- A request records intent only; WhatsApp ownership alone is not verification.
create or replace function public.request_verification() returns void language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  perform app.hit('verification:'||v,2,86400);
  update app.profiles set verification_requested_at=now() where id=v and not (verified_at is not null and (verified_until is null or verified_until>now())) and (verification_requested_at is null or verification_reviewed_at is not null and verification_reviewed_at>=verification_requested_at);
end $$;
create or replace function public.my_verification_request() returns text language sql stable security definer set search_path='' as $$
  select case when verified_at is not null and (verified_until is null or verified_until>now()) then 'verified' when verification_requested_at is null then 'none' when verification_reviewed_at is null or verification_requested_at>verification_reviewed_at then 'pending' else 'reviewed' end from app.profiles where id=app.me()
$$;
revoke all on function public.request_verification(),public.my_verification_request() from public,anon,authenticated;
grant execute on function public.request_verification(),public.my_verification_request() to authenticated;

create or replace function public.admin_users(p_q text default '', p_filter text default 'all', p_before timestamptz default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q text := replace(app.norm(p_q),'%','');
begin
  perform app.staff();
  return (select coalesce(jsonb_agg(app.mini(x::app.profiles)||jsonb_build_object('role',x.role,'status',x.status,'banned_until',x.banned_until,'ban_reason',x.ban_reason,'minor',x.is_minor,
      'posts',x.posts,'created_at',x.created_at,'last_seen',x.last_seen_at,'premium_until',x.premium_until,'verified_at',x.verified_at,'verified_until',x.verified_until,'verification_pending',x.verification_requested_at is not null and (x.verification_reviewed_at is null or x.verification_requested_at>x.verification_reviewed_at),
      'reports',(select count(*) from app.reports r where r.target_type='user' and r.target_id=x.id::text)) order by x.created_at desc),'[]')
    from (select * from app.profiles p where (q='' or p.norm like '%'||q||'%') and p.created_at<coalesce(p_before,'infinity')
      and case p_filter when 'banned' then p.banned_until>now() when 'staff' then p.role<>'user' when 'plus_active' then p.premium_until>now() when 'plus_expired' then p.premium_until<=now() when 'verify_pending' then p.verification_requested_at is not null and (p.verification_reviewed_at is null or p.verification_requested_at>p.verification_reviewed_at) else true end order by p.created_at desc limit 30) x);
end $$;
