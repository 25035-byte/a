-- Administration, ads, scheduled jobs, storage and realtime policies, grants
create or replace function app.log(a uuid, act text, tt text default null, ti text default null, d jsonb default '{}') returns void language sql security definer set search_path='' as $$
  insert into app.audit_log(admin_id,action,target_type,target_id,details) values (a,act,tt,ti,d)
$$;

create or replace function public.admin_stats() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform app.staff();
  return jsonb_build_object(
    'users',(select count(*) from app.profiles),'new_7d',(select count(*) from app.profiles where created_at>now()-interval '7 days'),
    'dau',(select count(*) from app.profiles where last_seen_at>now()-interval '1 day'),'mau',(select count(*) from app.profiles where last_seen_at>now()-interval '30 days'),
    'posts',(select count(*) from app.posts),'posts_24h',(select count(*) from app.posts where created_at>now()-interval '1 day'),
    'comments',(select count(*) from app.comments),'messages',(select count(*) from app.messages),'groups',(select count(*) from app.groups where status='visible'),
    'reports_open',(select count(*) from app.reports where status='open'),'banned',(select count(*) from app.profiles where banned_until>now()),
    'db_bytes',pg_database_size(current_database()),
    'storage_bytes',(select coalesce(sum((metadata->>'size')::bigint),0) from storage.objects),'files',(select count(*) from storage.objects),
    'daily',(select jsonb_agg(jsonb_build_object('d',d::date,'users',(select count(*) from app.profiles where created_at>=d and created_at<d+interval '1 day'),
       'posts',(select count(*) from app.posts where created_at>=d and created_at<d+interval '1 day')) order by d) from generate_series(current_date-13,current_date,interval '1 day') d));
end $$;

create or replace function public.admin_users(p_q text default '', p_filter text default 'all', p_before timestamptz default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare q text := replace(app.norm(p_q),'%','');
begin
  perform app.staff();
  return (select coalesce(jsonb_agg(app.mini(x::app.profiles)||jsonb_build_object('role',x.role,'status',x.status,'banned_until',x.banned_until,'ban_reason',x.ban_reason,'minor',x.is_minor,
      'posts',x.posts,'created_at',x.created_at,'last_seen',x.last_seen_at,'premium_until',x.premium_until,
      'reports',(select count(*) from app.reports r where r.target_type='user' and r.target_id=x.id::text)) order by x.created_at desc),'[]')
    from (select * from app.profiles p where (q='' or p.norm like '%'||q||'%') and p.created_at<coalesce(p_before,'infinity')
      and case p_filter when 'banned' then p.banned_until>now() when 'staff' then p.role<>'user' else true end order by p.created_at desc limit 30) x);
end $$;

-- p: {action: ban|unban|role|premium|warn, days, reason, role}
create or replace function public.admin_user_action(p_user uuid, p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(); ar text; tr text; act text := p->>'action';
begin
  select role into ar from app.profiles where id=a; select role into tr from app.profiles where id=p_user;
  if tr is null or a=p_user or (tr<>'user' and ar<>'admin') then raise exception 'forbidden'; end if;
  case act
    when 'ban' then
      if ar<>'admin' and coalesce((p->>'days')::int,0) not between 1 and 30 then raise exception 'forbidden'; end if;
      update app.profiles set banned_until=case when (p->>'days') is null then 'infinity' else now()+make_interval(days=>(p->>'days')::int) end, ban_reason=left(p->>'reason',300) where id=p_user;
    when 'unban' then update app.profiles set banned_until=null, ban_reason=null where id=p_user;
    when 'warn' then perform app.notify(p_user,'admin',null,false,null,null,null,jsonb_build_object('code','warning','text',left(p->>'reason',300)));
    when 'role' then
      if ar<>'admin' or p->>'role' not in ('user','moderator','admin') then raise exception 'forbidden'; end if;
      update app.profiles set role=p->>'role' where id=p_user;
    when 'premium' then
      if ar<>'admin' then raise exception 'forbidden'; end if;
      update app.profiles set premium_until=case when coalesce((p->>'days')::int,0)>0 then now()+make_interval(days=>(p->>'days')::int) end where id=p_user;
    else raise exception 'bad_input';
  end case;
  perform app.log(a,'user_'||act,'user',p_user::text,p);
end $$;

create or replace function public.admin_reports(p_status text default 'open', p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform app.staff();
  return (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'type',r.target_type,'target_id',r.target_id,'reason',r.reason,'details',r.details,'snapshot',r.snapshot,'status',r.status,
      'created_at',r.created_at,'reporter',(select username from app.profiles where id=r.reporter_id),'handler',(select username from app.profiles where id=r.handled_by),
      'same',(select count(*) from app.reports z where z.target_type=r.target_type and z.target_id=r.target_id)) order by r.id desc),'[]')
    from (select * from app.reports where status=p_status and id<coalesce(p_before,9223372036854775807) order by id desc limit 30) r);
end $$;

create or replace function app.target_author(tt text, ti text) returns uuid language sql stable security definer set search_path='' as $$
  select case tt when 'post' then (select author_id from app.posts where id=ti::bigint) when 'comment' then (select author_id from app.comments where id=ti::bigint)
    when 'message' then (select sender_id from app.messages where id=ti::bigint) when 'user' then ti::uuid when 'ask' then (select sender_id from app.asks where id=ti::bigint)
    when 'group' then (select owner_id from app.groups where id=ti::bigint) end
$$;

-- p_action: dismiss | remove | remove_ban (days) | ban (days)
create or replace function public.admin_report_resolve(p_id bigint, p_action text, p_days int default 7, p_note text default '') returns void language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(); r app.reports; u uuid; ar text; n int;
begin
  select * into r from app.reports where id=p_id for update; if not found or r.status<>'open' then raise exception 'not_found'; end if;
  if p_action not in ('dismiss','remove','remove_ban','ban') then raise exception 'bad_input'; end if;
  u := app.target_author(r.target_type,r.target_id); select role into ar from app.profiles where id=a;
  if p_action in ('remove','remove_ban') then
    if r.target_type='post' then
      update app.posts set status='removed', pinned_at=null where id=r.target_id::bigint and status='visible';
      get diagnostics n = row_count;
      if n>0 then update app.profiles p set posts=greatest(0,p.posts-1) from app.posts x where x.id=r.target_id::bigint and not x.is_anon and x.expires_at is null and p.id=x.author_id; end if;
    elsif r.target_type='comment' then update app.comments set status='removed', body='' where id=r.target_id::bigint;
    elsif r.target_type='message' then update app.messages set deleted_at=now(), body='', media=null where id=r.target_id::bigint;
    elsif r.target_type='group' then update app.groups set status='removed' where id=r.target_id::bigint and not official;
    elsif r.target_type='ask' then delete from app.asks where id=r.target_id::bigint; end if;
    if u is not null then
      perform app.notify(u,'admin',null,false,null,null,null,jsonb_build_object('code','content_removed','reason',r.reason,'text',left(p_note,300)));
      -- no visible penalty for anonymous content: it would point at the author
      if coalesce((r.snapshot->>'anon')::boolean,false) is false then update app.profiles set reputation=greatest(0,reputation-10) where id=u; end if;
    end if;
  end if;
  if p_action in ('remove_ban','ban') and u is not null then
    if (select role from app.profiles where id=u)<>'user' and ar<>'admin' then raise exception 'forbidden'; end if;
    if ar<>'admin' and coalesce(p_days,999)>30 then raise exception 'forbidden'; end if;
    update app.profiles set banned_until=case when p_days is null then 'infinity' else now()+make_interval(days=>p_days) end, ban_reason=r.reason where id=u;
  end if;
  update app.reports set status=case when p_action='dismiss' then 'dismissed' else 'actioned' end, handled_by=a, handled_at=now()
    where target_type=r.target_type and target_id=r.target_id and status='open';
  perform app.log(a,'report_'||p_action,r.target_type,r.target_id,jsonb_build_object('report',p_id,'reason',r.reason,'days',p_days,'note',p_note));
end $$;

-- Accountability: an admin can identify an anonymous author, only from a report, with a written reason, always logged.
create or replace function public.admin_reveal(p_report bigint, p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(true); r app.reports; u uuid;
begin
  if char_length(trim(coalesce(p_reason,'')))<10 then raise exception 'reason_required'; end if;
  select * into r from app.reports where id=p_report; if not found then raise exception 'not_found'; end if;
  u := app.target_author(r.target_type,r.target_id);
  perform app.log(a,'reveal_author',r.target_type,r.target_id,jsonb_build_object('report',p_report,'reason',p_reason));
  return app.mini_id(u);
end $$;

create or replace function public.admin_groups(p_q text default '') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a uuid := app.staff();
begin
  return (select coalesce(jsonb_agg(app.group_json(x::app.groups,a)||jsonb_build_object('status',x.status,'owner',(select username from app.profiles where id=x.owner_id))),'[]')
    from (select * from app.groups where norm like '%'||replace(app.norm(p_q),'%','')||'%' order by members desc, id limit 60) x);
end $$;
create or replace function public.admin_group_action(p_id bigint, p_action text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(true);
begin
  case p_action when 'remove' then update app.groups set status='removed' where id=p_id; when 'restore' then update app.groups set status='visible' where id=p_id;
    when 'official' then update app.groups set official=not official where id=p_id;
    when 'manage' then insert into app.group_members(group_id,user_id,role) values (p_id,a,'admin') on conflict (group_id,user_id) do update set role=case when app.group_members.role='owner' then 'owner' else 'admin' end, state='active';
    else raise exception 'bad_input'; end case;
  perform app.log(a,'group_'||p_action,'group',p_id::text);
end $$;

create or replace function public.admin_config() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform app.staff();
  return jsonb_build_object('words',(select coalesce(jsonb_agg(jsonb_build_object('word',word,'action',action) order by created_at desc),'[]') from app.banned_words),
    'flags',(select jsonb_object_agg(key,enabled) from app.flags),
    'ads',(select coalesce(jsonb_agg(to_jsonb(x) order by id desc),'[]') from app.ads x),
    'questions',(select coalesce(jsonb_agg(to_jsonb(q) order by day desc nulls last,id desc),'[]') from app.questions q));
end $$;
create or replace function public.admin_word(p_word text, p_action text) returns void language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(true);
begin
  if char_length(trim(p_word))<2 then raise exception 'bad_input'; end if;
  if p_action='delete' then delete from app.banned_words where word=p_word; else insert into app.banned_words(word,action) values (trim(p_word),p_action) on conflict (word) do update set action=p_action; end if;
  perform app.log(a,'word_'||p_action,'word',p_word);
end $$;
create or replace function public.admin_flag(p_key text, p_on boolean) returns void language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(true);
begin update app.flags set enabled=p_on where key=p_key; if not found then raise exception 'bad_input'; end if; perform app.log(a,'flag','flag',p_key,jsonb_build_object('on',p_on)); end $$;
create or replace function public.admin_ad(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(true); i bigint := (p->>'id')::bigint;
begin
  if p->>'op'='delete' then delete from app.ads where id=i;
  elsif p->>'op'='toggle' then update app.ads set active=not active where id=i;
  else
    if (p->>'post_id') is not null and not exists(select 1 from app.posts where id=(p->>'post_id')::bigint and status='visible' and not is_anon) then raise exception 'not_found'; end if;
    if char_length(trim(coalesce(p->>'title','')))<2 or (coalesce(p->>'url','')<>'' and p->>'url' !~ '^https://') then raise exception 'bad_input'; end if;
    insert into app.ads(title,body,url,post_id,ends_at) values (left(trim(p->>'title'),80),left(coalesce(p->>'body',''),240),nullif(p->>'url',''),(p->>'post_id')::bigint,now()+make_interval(days=>greatest(1,coalesce((p->>'days')::int,30))));
  end if;
  perform app.log(a,'ad_'||coalesce(p->>'op','create'),'ad',i::text,p);
end $$;
create or replace function public.admin_question(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(true);
begin
  if p->>'op'='delete' then delete from app.questions where id=(p->>'id')::bigint;
  else
    if char_length(trim(coalesce(p->>'ar','')))<5 or char_length(trim(coalesce(p->>'fr','')))<5 then raise exception 'bad_input'; end if;
    insert into app.questions(ar,fr,day) values (trim(p->>'ar'),trim(p->>'fr'),nullif(p->>'day','')::date) on conflict (day) do update set ar=excluded.ar, fr=excluded.fr;
  end if;
  perform app.log(a,'question_'||coalesce(p->>'op','create'),'question',p->>'id',p);
end $$;
create or replace function public.admin_broadcast(p_ar text, p_fr text) returns int language plpgsql security definer set search_path='' as $$
declare a uuid := app.staff(true); n int;
begin
  perform app.hit('broadcast', 5, 86400);
  if char_length(trim(p_ar)) not between 3 and 300 or char_length(trim(p_fr)) not between 3 and 300 then raise exception 'bad_input'; end if;
  insert into app.notifications(user_id,type,data) select id,'admin',jsonb_build_object('code','broadcast','ar',trim(p_ar),'fr',trim(p_fr)) from app.profiles where status='active';
  get diagnostics n = row_count;
  perform app.log(a,'broadcast',null,null,jsonb_build_object('ar',p_ar,'fr',p_fr,'count',n)); return n;
end $$;
create or replace function public.admin_audit(p_before bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform app.staff(true);
  return (select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'admin',(select username from app.profiles where id=l.admin_id),'action',l.action,'target_type',l.target_type,'target_id',l.target_id,'details',l.details,'created_at',l.created_at) order by l.id desc),'[]')
    from (select * from app.audit_log where id<coalesce(p_before,9223372036854775807) order by id desc limit 40) l);
end $$;

-- Why a banned member cannot get in
create or replace function public.ban_status() returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('until',case when banned_until='infinity' then null else banned_until end,'permanent',banned_until='infinity','reason',ban_reason) from app.profiles where id=auth.uid() and banned_until>now()
$$;

-- Clearly labelled ads; served only while the "ads" switch is on, never to Premium members
create or replace function public.next_ad() returns jsonb language plpgsql security definer set search_path='' as $$
declare v uuid := app.me(); a app.ads; p app.posts;
begin
  if not app.flag('ads') or exists(select 1 from app.profiles where id=v and premium_until>now()) then return null; end if;
  select * into a from app.ads where active and starts_at<=now() and (ends_at is null or ends_at>now()) and (post_id is null or app.flag('sponsored_posts')) order by random() limit 1;
  if not found then return null; end if;
  update app.ads set impressions=impressions+1 where id=a.id;
  if a.post_id is not null then select * into p from app.posts where id=a.post_id; if not app.can_see(p,v) then return null; end if; end if;
  return jsonb_build_object('id',a.id,'title',a.title,'body',a.body,'url',a.url,'post',case when a.post_id is not null then app.post_json(p,v) end);
end $$;
create or replace function public.ad_click(p_id bigint) returns void language sql security definer set search_path='' as $$ update app.ads set clicks=clicks+1 where id=p_id and app.me() is not null $$;

-- Retention: keep only what the product needs
create or replace function app.cleanup() returns void language plpgsql security definer set search_path='' as $$
begin
  delete from app.posts where expires_at < now()-interval '1 day' and not exists(select 1 from app.reports r where r.target_type='post' and r.target_id=posts.id::text and r.status='open');
  delete from app.notifications where created_at < now()-interval '90 days';
  delete from app.rate_limits where started < now()-interval '2 days';
  update app.asks set sender_hash=null where sender_hash is not null and created_at < now()-interval '7 days';
  delete from app.reputation_events where day < current_date-30;
  delete from app.reports where status<>'open' and handled_at < now()-interval '180 days';
end $$;

-- Seeds: switches, moderation words, question bank, official communities (no fake users or posts)
insert into app.secrets values ('salt',encode(extensions.gen_random_bytes(24),'hex')),('worker_key',encode(extensions.gen_random_bytes(32),'hex')) on conflict do nothing;
insert into app.flags values ('ads',false),('sponsored_posts',false),('premium',false) on conflict do nothing;
insert into app.banned_words(word,action) values ('قحبة','block'),('شرموطة','block'),('شرموط','block'),('منيوك','block'),('كس امك','block'),('pute','block'),('salope','block'),('fdp','block'),
 ('صورك عندي','flag'),('ننشر صورك','flag'),('انشر صورك','flag'),('سأنشر صورك','flag'),('فضحك','flag'),('سأفضحك','flag'),('ارسل المال','flag'),('je publie tes photos','flag'),('tes photos','flag'),('انتحر','flag'),('الانتحار','flag') on conflict do nothing;
insert into app.questions(ar,fr) values
 ('ما القرار الذي غيّر حياتك أكثر من غيره؟','Quelle décision a le plus changé votre vie ?'),
 ('لو أصلحت شيئًا واحدًا في مدينتك غدًا، ماذا يكون؟','Si vous pouviez réparer une seule chose dans votre ville demain, ce serait quoi ?'),
 ('ما الكأس الأفضل: الأول أم الثاني أم الثالث؟ ولماذا؟','Quel est le meilleur verre de thé : le premier, le deuxième ou le troisième ? Pourquoi ?'),
 ('ما النصيحة التي تمنيت لو سمعتها قبل دخول الجامعة؟','Quel conseil auriez-vous aimé recevoir avant l''université ?'),
 ('ما العادة الصغيرة التي حسّنت يومك؟','Quelle petite habitude a amélioré vos journées ?'),
 ('من الشخص الذي لم تشكره كما يستحق؟','Qui n''avez-vous jamais remercié comme il le mérite ?'),
 ('ما أجمل مكان زرته في موريتانيا؟','Quel est le plus bel endroit que vous ayez visité en Mauritanie ?'),
 ('ما المهارة التي تريد تعلمها هذا العام؟','Quelle compétence voulez-vous apprendre cette année ?'),
 ('ما الشيء الذي يفهمه الناس خطأً عنك؟','Qu''est-ce que les gens comprennent mal à votre sujet ?'),
 ('أغنية أو قصيدة تعيدك إلى الطفولة؟','Une chanson ou un poème qui vous ramène à l''enfance ?'),
 ('هل تفضل البقاء أم السفر للعمل؟ ولماذا؟','Rester ou partir travailler ailleurs ? Pourquoi ?'),
 ('ما آخر شيء جعلك تضحك من قلبك؟','Quelle est la dernière chose qui vous a fait vraiment rire ?'),
 ('ما الكتاب أو الفيلم الذي تنصح به الجميع؟','Quel livre ou film recommandez-vous à tout le monde ?'),
 ('كيف تتعامل مع يوم سيئ؟','Comment gérez-vous une mauvaise journée ?');
insert into app.groups(slug,name,name_fr,description,description_fr,rules,rules_fr,icon,hue,cover,category,official) values
 ('fadfada','فضفضة','Confidences','قل ما يثقل عليك. هنا من يسمع دون أن يحكم.','Dites ce qui vous pèse. Ici, on écoute sans juger.','تكلّم عن نفسك لا عن غيرك.
لا تسخر من ألم أحد.
لا تذكر أسماء حقيقية.','Parlez de vous, pas des autres.
Ne vous moquez de la peine de personne.
Ne citez aucun vrai nom.','cloud',0,'p-0-0','feelings',true),
 ('university','الحياة الجامعية','Vie universitaire','الدروس والامتحانات والمنح والسكن، وكل ما بينها.','Cours, examens, bourses, logement et tout le reste.','لا تنشر أسئلة امتحان مسرّبة.
لا تشهّر بأستاذ أو طالب.','Pas de sujets d''examen divulgués.
Pas de diffamation d''enseignants ou d''étudiants.','graduation',1,'p-1-1','university',true),
 ('nouakchott','نواكشوط','Nouakchott','أخبار الأحياء والأماكن والخدمات في العاصمة.','Quartiers, lieux et services de la capitale.','تحقق من الخبر قبل نشره.
لا تنشر صور أشخاص دون إذنهم.','Vérifiez avant de publier.
Pas de photos de personnes sans leur accord.','map',2,'p-2-2','nouakchott',true),
 ('tech','التكنولوجيا والبرمجة','Tech et code','أسئلة برمجية ومشاريع وفرص تعلّم.','Questions de code, projets et apprentissage.','اشرح ما جرّبته قبل أن تسأل.
احترم المبتدئين.','Expliquez ce que vous avez essayé.
Respectez les débutants.','code',3,'p-3-3','tech',true),
 ('sports','الرياضة','Sport','المرابطون والدوري وكل المباريات.','Les Mourabitounes, le championnat et tous les matchs.','ناقش اللعب لا اللاعب.
لا للشتائم بين الجماهير.','Critiquez le jeu, pas la personne.
Pas d''insultes entre supporters.','trophy',4,'p-4-4','sports',true),
 ('jobs','فرص العمل','Emploi','عروض عمل وتدريب ونصائح للمقابلات.','Offres, stages et conseils d''entretien.','اذكر المكان ونوع العقد.
يُمنع طلب المال من المتقدمين.','Précisez le lieu et le contrat.
Interdit de demander de l''argent aux candidats.','briefcase',5,'p-0-5','jobs',true),
 ('society','النقاشات الاجتماعية','Débats de société','قضايا المجتمع بنقاش هادئ.','Les sujets de société, débattus calmement.','ناقش الفكرة لا صاحبها.
لا لخطاب الكراهية والقبلية.','Discutez l''idée, pas la personne.
Aucun discours de haine.','scale',6,'p-1-6','society',true),
 ('games','الألعاب','Jeux vidéo','فرق ومنافسات وتوصيات ألعاب.','Équipes, tournois et recommandations.','لا لبيع الحسابات.
لا للغش.','Pas de vente de comptes.
Pas de triche.','gamepad',7,'p-2-7','games',true),
 ('culture','الثقافة والفن','Culture et art','شعر وموسيقى وصور وتراث.','Poésie, musique, photo et patrimoine.','اذكر صاحب العمل.
انشر ما يحق لك نشره.','Citez l''auteur.
Publiez ce que vous avez le droit de publier.','palette',8,'p-3-8','culture',true),
 ('advice','الأسئلة والنصائح','Questions et conseils','اسأل مجرّبًا قبل أن تقرر.','Demandez à ceux qui ont essayé.','النصيحة الطبية والقانونية من أهلها.
اشكر من ساعدك.','Pour le médical et le juridique, voyez un professionnel.
Remerciez ceux qui aident.','help',1,'p-4-1','advice',true)
on conflict do nothing;

-- Storage
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('media','media',true,2097152,array['image/webp','image/jpeg']),
 ('chat','chat',false,3145728,array['image/webp','image/jpeg','audio/webm','audio/mp4','audio/ogg']) on conflict (id) do nothing;
create policy "media insert" on storage.objects for insert to authenticated with check (bucket_id='media' and public.can_upload_media(name));
create policy "chat insert" on storage.objects for insert to authenticated with check (bucket_id='chat' and public.can_chat_file(name,true));
create policy "chat read" on storage.objects for select to authenticated using (bucket_id='chat' and public.can_chat_file(name,false));

-- Realtime (private channels)
create policy "listen" on realtime.messages for select to authenticated using (public.can_topic((select realtime.topic()),false));
create policy "speak" on realtime.messages for insert to authenticated with check (extension in ('broadcast','presence') and public.can_topic((select realtime.topic()),true));

-- Grants: nothing is callable unless listed
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig, p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f'
    and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname like 'svc\_%' then execute format('grant execute on function %s to service_role', f.sig);
    else execute format('grant execute on function %s to authenticated, service_role', f.sig); end if;
    if f.proname in ('username_available','login_attempt','get_post','get_profile','comments_list','ask_profile','ask_send','push_public_key') then execute format('grant execute on function %s to anon', f.sig); end if;
  end loop;
end $$;
revoke all on all functions in schema app from public;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
