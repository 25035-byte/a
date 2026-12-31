-- Sign-up and sign-in with a Mauritanian number. No SMS, so a number is an identifier, not a proof.
-- Only a keyed hash is stored: nobody, staff included, can read a member's number back,
-- and no function a client can call links a number to an account.
alter table app.profiles add column phone_hash text;
create unique index profiles_phone on app.profiles (phone_hash) where phone_hash is not null;
insert into app.secrets values ('phone_key', encode(extensions.gen_random_bytes(32),'hex')) on conflict do nothing;

create or replace function app.phone_hash(p text) returns text language plpgsql stable security definer set search_path='' as $$
declare d text := regexp_replace(translate(coalesce(p,''),'٠١٢٣٤٥٦٧٨٩','0123456789'),'[^0-9]','','g');
begin
  d := regexp_replace(d,'^(00)?222([0-9]{8})$','\2');
  if d !~ '^[234][0-9]{7}$' then raise exception 'bad_phone'; end if;
  return encode(extensions.hmac(d,(select value from app.secrets where key='phone_key'),'sha256'),'hex');
end $$;

create or replace function public.svc_phone_free(p_phone text) returns boolean language sql stable security definer set search_path='' as $$
  select not exists(select 1 from app.profiles where phone_hash=app.phone_hash(p_phone))
$$;
-- id is a phone number or a username
create or replace function public.svc_find(p_id text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h text;
begin
  if p_id ~ '^\s*@?[A-Za-z]' then return public.svc_user(ltrim(trim(p_id),'@')); end if;
  begin h := app.phone_hash(p_id); exception when others then return null; end;
  return (select jsonb_build_object('id',id,'hash',recovery_hash,'username',username) from app.profiles where phone_hash=h);
end $$;
create or replace function public.svc_set_phone(p_id uuid, p_phone text) returns void language plpgsql security definer set search_path='' as $$
begin
  update app.profiles set phone_hash=app.phone_hash(p_phone) where id=p_id;
exception when unique_violation then raise exception 'phone_taken';
end $$;
create or replace function public.has_phone() returns boolean language sql stable security definer set search_path='' as $$
  select phone_hash is not null from app.profiles where id=app.me()
$$;
create or replace function public.export_data() returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me();
begin
  perform app.hit('export:'||v, 5, 86400);
  return jsonb_build_object('exported_at',now(),
    'profile',(select to_jsonb(p) - 'recovery_hash' - 'phone_hash' - 'norm' from app.profiles p where id=v),
    'posts',(select coalesce(jsonb_agg(to_jsonb(x)-'norm'-'author_id'),'[]') from app.posts x where author_id=v),
    'comments',(select coalesce(jsonb_agg(to_jsonb(x)-'author_id'),'[]') from app.comments x where author_id=v),
    'messages',(select coalesce(jsonb_agg(jsonb_build_object('conversation',conv_id,'kind',kind,'body',body,'created_at',created_at)),'[]') from app.messages where sender_id=v and deleted_at is null),
    'following',(select coalesce(jsonb_agg(p.username),'[]') from app.follows f join app.profiles p on p.id=f.followee where f.follower=v),
    'groups',(select coalesce(jsonb_agg(g.name),'[]') from app.group_members m join app.groups g on g.id=m.group_id where m.user_id=v),
    'questions_received',(select coalesce(jsonb_agg(jsonb_build_object('body',body,'created_at',created_at)),'[]') from app.asks where user_id=v));
end $$;

revoke all on function app.phone_hash(text), public.svc_phone_free(text), public.svc_find(text), public.svc_set_phone(uuid,text), public.has_phone(), public.export_data() from public, anon, authenticated;
grant execute on function public.svc_phone_free(text), public.svc_find(text), public.svc_set_phone(uuid,text) to service_role;
grant execute on function public.has_phone(), public.export_data() to authenticated;
