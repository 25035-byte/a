import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Ban, CalendarDays, Flag, Inbox, MessageCircle, MoreHorizontal, Settings, Share, UserMinus } from 'lucide-react';
import QR from 'qrcode';
import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FeedList } from '@/features/FeedList';
import { FollowBtn, Person } from '@/features/People';
import { ProfileForm } from '@/features/ProfileForm';
import { Rich } from '@/features/Rich';
import { rpc } from '@/lib/api';
import { saveBlob } from '@/lib/card';
import { copy, qc, share, useAct } from '@/lib/hooks';
import { ago, errorText, month, num, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Comment, Mini, Profile } from '@/lib/types';
import { ACCENTS, Avatar, Cover } from '@/ui/Art';
import { catName } from '@/ui/icons';
import { Button, Confirm, Empty, Failed, Head, IconBtn, MenuSheet, PostSkeleton, RowSkeleton, Sheet, Tabs } from '@/ui/kit';
import { LEVELS, Name } from '@/ui/Name';

type Tab = 'user' | 'replies' | 'media' | 'saved' | 'mine_anon';
export default function ProfilePage() {
  const { username = '' } = useParams(); const { t, ar, lang } = useT(); const nav = useNavigate(); const guest = useStore((s) => s.status !== 'in'); const q = useQuery({ queryKey: ['profile', username], queryFn: () => rpc<Profile>('get_profile', { p_username: username }) }); const p = q.data;
  const [tab, setTab] = useState<Tab>('user'); const [menu, setMenu] = useState(false); const [edit, setEdit] = useState(false); const [qr, setQr] = useState(false); const [list, setList] = useState<null | 'followers' | 'following'>(null); const [blk, setBlk] = useState(false); const { busy, run } = useAct();
  useEffect(() => { setTab('user'); setList(null); }, [username]);
  if (!p) return <><Head title={<bdi>@{username}</bdi>} />{q.isPending ? <PostSkeleton /> : q.error?.message === 'not_found' ? <Empty title={t('الحساب غير متاح', 'Compte indisponible')} text={t('تحقق من المعرف وأعد المحاولة.', 'Vérifiez l’identifiant.')} /> : <Failed error={errorText(q.error)} retry={() => q.refetch()} />}</>;
  const url = `${location.origin}/u/${p.username}`; const accent = ACCENTS[p.accent] ?? ACCENTS.nila; const need = (f: () => void) => () => (guest ? nav('/login') : f());
  const none = (x: string) => <Empty title={x} />;
  const stat = (n: number, l: string, f?: () => void) => <button type="button" disabled={!f} onClick={f} className="text-start"><span className="font-bold tabular-nums">{num(n)}</span> <span className="text-sm text-muted">{l}</span></button>;
  return (
    <div className="native-profile" style={{ '--brand': accent, ...(p.accent !== 'nila' ? { '--brand-ink': `color-mix(in srgb, ${accent} 50%, var(--ink))`, '--soft': `color-mix(in srgb, ${accent} 22%, var(--bg))` } : {}) } as CSSProperties}>
      <Head title={p.name} sub={<bdi>@{p.username}</bdi>}><IconBtn label={t('مشاركة الحساب', 'Partager le compte')} onClick={() => setQr(true)}><Share size={20} /></IconBtn>{p.is_me ? <IconBtn label={t('الإعدادات', 'Paramètres')} onClick={() => nav('/settings')}><Settings size={20} /></IconBtn> : <IconBtn label={t('خيارات', 'Options')} onClick={() => setMenu(true)}><MoreHorizontal size={21} /></IconBtn>}</Head>
      <Cover code={p.cover} className="native-cover block h-40 w-full md:h-52" />
      <div className="profile-intro px-4 pb-4">
        <div className="flex items-end justify-between gap-2"><div className="relative -mt-11 rounded-full bg-bg p-1.5"><Avatar u={p} size={88} /></div>
          <div className="flex gap-2 pb-1">{p.is_me ? <Button size="sm" v="line" onClick={() => setEdit(true)}>{t('تعديل الملف', 'Modifier le profil')}</Button> : p.blocked ? <Button size="sm" v="line" busy={busy} onClick={() => run(async () => { await rpc('block', { p_user: p.id, p_on: false }); await qc.invalidateQueries({ queryKey: ['profile', username] }); })}>{t('إلغاء الحظر', 'Débloquer')}</Button> : <>{p.can_dm && <Button size="sm" v="soft" busy={busy} onClick={() => run(async () => nav(`/messages/${await rpc<string>('conv_dm', { p_user: p.id })}`))}><MessageCircle size={16} />{t('مراسلة', 'Écrire')}</Button>}{(p.can_follow || p.followed) && (guest ? <Button size="sm" onClick={() => nav('/login')}>{t('متابعة', 'Suivre')}</Button> : <FollowBtn key={String(p.followed)} id={p.id} followed={p.followed} back={p.follows_me} />)}</>}</div></div>
        <h2 className="mt-1 text-xl leading-7"><Name u={p} className="font-bold!" /></h2><p className="flex items-center gap-2 text-sm text-muted"><bdi>@{p.username}</bdi>{p.follows_me && <span className="rounded-md bg-surface px-1.5 text-[13px]">{t('يتابعك', 'Vous suit')}</span>}</p>
        {p.suspended && <p className="mt-2 text-sm text-danger">{t('هذا الحساب موقوف حاليًا.', 'Ce compte est suspendu.')}</p>}
        {p.bio && <div className="mt-2"><Rich text={p.bio} /></div>}
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted"><span className="font-medium text-brand-ink">{LEVELS[p.level][ar ? 0 : 1]}</span><span className="inline-flex items-center gap-1.5"><CalendarDays size={14} />{t(`انضم في ${month(p.created_at)}`, `Membre depuis ${month(p.created_at)}`)}</span>{p.last_seen && Date.now() - +new Date(p.last_seen) < 130_000 && <span className="text-acacia">{t('متصل الآن', 'En ligne')}</span>}</p>
        <div className="profile-stats mt-4 grid grid-cols-3 gap-2 rounded-xl border border-line bg-card p-3 [&>button]:min-w-0 [&>button]:min-h-11 [&>button>span]:block">{stat(p.posts, t('منشور', 'publications'))}{stat(p.followers, t('متابع', 'abonnés'), need(() => setList('followers')))}{stat(p.following, t('يتابع', 'abonnements'), need(() => setList('following')))}</div>
        {!!p.interests.length && <p className="mt-2.5 text-sm text-muted">{t('يهتم بـ', 'S’intéresse à : ')} {p.interests.map((i) => catName(i, lang)).join(ar ? '، ' : ', ')}</p>}
        {p.is_me && <div className="mt-3 grid grid-cols-2 gap-2"><Link to="/settings/verify" className="btn btn-line min-h-11 px-2 text-center text-sm">{t('العلامة الزرقاء','Badge vérifié')}</Link><Link to="/settings/plus" className="btn btn-soft min-h-11 px-2 text-center text-sm">{t('مجهول بلس','Majhoul Plus')}</Link></div>}{p.inbox && !p.is_me && <Link to={`/ask/${p.username}`} className="btn btn-soft mt-3 h-11 w-full gap-2 text-sm"><Inbox size={17} />{t('اسألني دون ذكر اسمك', 'Me poser une question anonyme')}</Link>}
      </div>
      {guest ? <Empty title={t('سجّل الدخول لرؤية المنشورات', 'Connectez-vous pour voir les publications')}><Button size="sm" onClick={() => nav('/login')}>{t('دخول', 'Connexion')}</Button></Empty> : p.blocked ? null : <>
        <Tabs value={tab} onChange={setTab} fill tabs={[['user', t('المنشورات', 'Publications')], ['replies', t('الردود', 'Réponses')], ['media', t('الوسائط', 'Médias')], ...(p.is_me ? [['saved', t('المحفوظات', 'Enregistrés')], ['mine_anon', t('المخفية', 'Masquées')]] as [Tab, string][] : [])]} />
        {tab === 'mine_anon' && <p className="border-b border-line px-4 py-2.5 text-[13px] text-muted">{t('منشوراتك المجهولة والمؤقتة. لا يراها هنا أحد سواك.', 'Vos publications anonymes et temporaires. Visibles ici par vous seul.')}</p>}
        {tab === 'replies' ? <Replies username={p.username} /> : <FeedList key={tab} mode={tab} id={p.username} empty={none({ user: t('لا منشورات بعد', 'Aucune publication'), media: t('لا صور بعد', 'Aucune image'), saved: t('لم تحفظ أي منشور بعد', 'Rien d’enregistré'), mine_anon: t('لا منشورات مخفية', 'Aucune publication masquée') }[tab])} />}</>}
      <MenuSheet open={menu} onClose={() => setMenu(false)} title={p.name} items={guest ? [] : [p.follows_me && { icon: <UserMinus size={20} />, label: t('إزالته من متابعيك', 'Retirer de vos abonnés'), run: () => void run(async () => { await rpc('remove_follower', { p_user: p.id }); await qc.invalidateQueries({ queryKey: ['profile', username] }); }, t('أُزيل', 'Retiré')) }, { icon: <Flag size={20} />, label: t('إبلاغ عن الحساب', 'Signaler le compte'), run: () => useStore.setState({ report: { type: 'user', id: p.id } }) }, !p.blocked && { icon: <Ban size={20} />, label: t('حظر', 'Bloquer'), danger: true, run: () => setBlk(true) }]} />
      <Confirm open={blk} onClose={() => setBlk(false)} title={t(`حظر ${p.name}؟`, `Bloquer ${p.name} ?`)} text={t('لن يستطيع مراسلتك ولا رؤية ملفك ومنشوراتك الموقّعة باسمك.', 'Il ne pourra plus vous écrire ni voir votre profil et vos publications signées.')} action={t('حظر', 'Bloquer')} onYes={() => run(async () => { await rpc('block', { p_user: p.id, p_on: true }); await Promise.all([qc.invalidateQueries({ queryKey: ['profile', username] }), qc.invalidateQueries({ queryKey: ['feed'] })]); })} />
      {p.is_me && <ProfileForm open={edit} onClose={() => setEdit(false)} onSaved={() => void qc.invalidateQueries({ queryKey: ['profile', username] })} />}
      <ShareSheet open={qr} onClose={() => setQr(false)} url={url} name={p.name} p={p} />
      <Follows kind={list} onClose={() => setList(null)} username={p.username} />
    </div>
  );
}
export function ShareSheet({ open, onClose, url, name, p }: { open: boolean; onClose: () => void; url: string; name: string; p: { avatar: string; frame: string } }) {
  const { t } = useT(); const [svg, setSvg] = useState(''); useEffect(() => { if (open) void QR.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'H', color: { dark: '#12351a', light: '#ffffff' } }).then(setSvg); }, [open, url]);
  const save = () => void QR.toDataURL(url, { width: 1024, margin: 2, color: { dark: '#12351a', light: '#ffffff' } }).then(async (d) => saveBlob(await (await fetch(d)).blob(), 'majhoul-qr.png'));
  return <Sheet open={open} onClose={onClose} title={t('مشاركة', 'Partager')}><div className="relative mx-auto w-56 rounded-3xl bg-white p-3"><div dangerouslySetInnerHTML={{ __html: svg }} /><span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white p-1"><Avatar u={{ avatar: p.avatar }} size={44} /></span></div><p className="mt-3 text-center font-semibold">{name}</p><p dir="ltr" className="truncate text-center text-sm text-muted">{url.replace(/^https?:\/\//, '')}</p><div className="mt-4 flex gap-2"><Button className="flex-1" onClick={() => share(url, name, t('نُسخ الرابط', 'Lien copié'))}>{t('مشاركة الرابط', 'Partager le lien')}</Button><Button v="line" className="flex-1" onClick={() => copy(url, t('نُسخ الرابط', 'Lien copié'))}>{t('نسخ', 'Copier')}</Button></div><button type="button" onClick={save} className="mt-3 h-9 w-full text-sm font-medium text-brand-ink">{t('حفظ رمز QR كصورة', 'Enregistrer le QR code')}</button></Sheet>;
}
function Replies({ username }: { username: string }) {
  const { t } = useT(); const nav = useNavigate(); const q = useInfiniteQuery({ queryKey: ['replies', username], queryFn: ({ pageParam }) => rpc<Comment[]>('user_replies', { p_username: username, p_before: pageParam }), initialPageParam: null as number | null, getNextPageParam: (l) => (l.length === 20 ? l.at(-1)!.id : undefined) }); const all = q.data?.pages.flat() ?? [];
  if (q.isPending) return <PostSkeleton n={3} />; if (!all.length) return <Empty title={t('لا ردود بعد', 'Aucune réponse')} />;
  return <div>{all.map((c) => <button key={c.id} type="button" onClick={() => nav(`/post/${c.post_id}`)} className="block w-full border-b border-line px-4 py-3 text-start hover:bg-surface"><p className="truncate text-[13px] text-muted">{t(`رد على ${c.post_author ?? 'مجهول'}: `, `Réponse à ${c.post_author ?? 'Anonyme'} : `)}{c.post_body}</p><p dir="auto" className="mt-0.5 whitespace-pre-wrap break-words">{c.body}</p><p className="text-[13px] text-muted">{ago(c.created_at)}</p></button>)}{q.hasNextPage && <div className="flex justify-center py-4"><Button size="sm" v="soft" busy={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t('المزيد', 'Plus')}</Button></div>}</div>;
}
function Follows({ kind, onClose, username }: { kind: null | 'followers' | 'following'; onClose: () => void; username: string }) {
  const { t } = useT(); const me = useStore((s) => s.me); const q = useInfiniteQuery({ queryKey: ['follows', username, kind], enabled: !!kind, queryFn: ({ pageParam }) => rpc<(Mini & { bio: string; at: string; followed: boolean })[]>('list_follows', { p_username: username, p_kind: kind, p_before: pageParam }), initialPageParam: null as string | null, getNextPageParam: (l) => (l.length >= 30 ? l.at(-1)!.at : undefined) }); const all = q.data?.pages.flat() ?? [];
  return <Sheet open={!!kind} onClose={onClose} title={kind === 'followers' ? t('المتابعون', 'Abonnés') : t('يتابع', 'Abonnements')}><div className="-mx-4 min-h-64">{q.isPending ? <RowSkeleton n={4} /> : all.length ? all.map((u) => <Person key={u.id} u={u}>{u.id !== me?.id && <FollowBtn id={u.id} followed={u.followed} />}</Person>) : <Empty title={t('القائمة فارغة', 'Liste vide')} />}{q.hasNextPage && <div className="flex justify-center py-2"><Button size="sm" v="soft" onClick={() => q.fetchNextPage()}>{t('المزيد', 'Plus')}</Button></div>}</div></Sheet>;
}
