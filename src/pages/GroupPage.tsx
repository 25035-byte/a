import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, Flag, Link2, Lock, LogOut, MessageCircle, MoreHorizontal, Settings, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FeedList } from '@/features/FeedList';
import { GroupForm } from '@/features/GroupForm';
import { JoinBtn, Person } from '@/features/People';
import { PeoplePick } from '@/features/PeoplePick';
import { PostItem } from '@/features/PostItem';
import { rpc } from '@/lib/api';
import { copy, qc, useAct } from '@/lib/hooks';
import { count, errorText, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Group, GroupRole, Mini, Post } from '@/lib/types';
import { Cover } from '@/ui/Art';
import { GroupIcon } from '@/ui/icons';
import { Button, Confirm, Empty, Failed, Head, IconBtn, MenuSheet, PostSkeleton, RowSkeleton, Tabs } from '@/ui/kit';
import { Rich } from '@/features/Rich';

type Mem = Mini & { group_role: GroupRole; state: string };
const ROLE: Record<GroupRole, [string, string]> = { owner: ['المالك', 'Propriétaire'], admin: ['مدير', 'Admin'], moderator: ['مشرف', 'Modérateur'], member: ['عضو', 'Membre'] };
export default function GroupPage() {
  const { slug = '' } = useParams(); const { t, ar } = useT(); const nav = useNavigate(); const q = useQuery({ queryKey: ['group', slug], queryFn: () => rpc<Group>('group_get', { p_slug: slug }) }); const g = q.data;
  const pinned = useQuery({ queryKey: ['pinned', slug], queryFn: () => rpc<Post[]>('group_pinned', { p_slug: slug }), enabled: !!g && (!g.private || !!g.role) });
  const [tab, setTab] = useState<'posts' | 'about' | 'members' | 'pending'>('posts'); const [menu, setMenu] = useState(false); const [form, setForm] = useState(false); const [leave, setLeave] = useState(false); const [inv, setInv] = useState(false); const { busy, run } = useAct();
  if (!g) return <><Head title={t('مجموعة', 'Groupe')} />{q.isPending ? <PostSkeleton /> : <Failed error={errorText(q.error)} retry={() => q.refetch()} />}</>;
  const name = ar ? g.name : (g.name_fr ?? g.name); const mod = g.role && g.role !== 'member'; const adm = g.role === 'owner' || g.role === 'admin'; const inside = !g.private || !!g.role; const rules = (ar ? g.rules : (g.rules_fr ?? g.rules)) ?? ''; const link = `${location.origin}/join/${g.invite_code}`;
  const write = () => useStore.setState({ composer: { group: g } });
  return (
    <>
      <Head title={name}><IconBtn label={t('خيارات', 'Options')} onClick={() => setMenu(true)}><MoreHorizontal size={21} /></IconBtn></Head>
      <Cover code={g.cover} className="native-group-cover block h-36 w-full md:h-44" />
      <div className="profile-intro px-4 pb-4"><div className="relative -mt-8 mb-2 w-fit rounded-[24px] bg-bg p-1"><GroupIcon g={g} size={68} /></div>
        <h2 className="flex items-center gap-1.5 text-xl font-bold leading-7">{name}{g.official && <BadgeCheck size={19} className="text-brand-ink" aria-label={t('مجموعة رسمية', 'Groupe officiel')} />}{g.private && <Lock size={16} className="text-muted" />}</h2>
        <p className="text-sm text-muted">{count(g.members, 'عضو واحد', 'عضوان', 'أعضاء', 'عضوًا', 'membre', 'membres')}{t('، ', ', ')}{count(g.posts, 'منشور واحد', 'منشوران', 'منشورات', 'منشورًا', 'publication', 'publications')}</p>
        <p className="mt-2">{ar ? g.description : (g.description_fr ?? g.description)}</p>
        <div className="mt-3 flex gap-2">{g.role ? <><Button size="sm" onClick={write}>{t('اكتب في المجموعة', 'Écrire ici')}</Button><Button size="sm" v="soft" busy={busy} onClick={() => run(async () => nav(`/messages/${await rpc<string>('group_chat', { p_slug: slug })}`))}><MessageCircle size={16} />{t('الدردشة', 'Discussion')}</Button></> : <JoinBtn key={String(g.state)} g={g} />}</div>
      </div>
      <Tabs value={tab} onChange={setTab} fill tabs={[['posts', t('المنشورات', 'Publications')], ['about', t('القوانين', 'Règles')], ['members', t('الأعضاء', 'Membres')], ...(mod && g.private ? [['pending', t('الطلبات', 'Demandes'), g.pending] as ['pending', string, number]] : [])]} />
      {!inside && tab !== 'about' ? <Empty art={<Lock size={34} className="text-muted" />} title={t('هذه مجموعة خاصة', 'Ce groupe est privé')} text={t('ينضم إليها من يوافق عليه المشرفون.', 'Les modérateurs approuvent chaque adhésion.')} />
        : tab === 'posts' ? <>{pinned.data?.map((p) => <PostItem key={'p' + p.id} post={p} showGroup={false} />)}<FeedList mode="group" id={slug} showGroup={false} empty={<Empty title={t('لا منشورات بعد', 'Pas encore de publication')} text={g.role ? t('افتتح النقاش بأول منشور.', 'Ouvrez la discussion.') : undefined}>{g.role && <Button size="sm" onClick={write}>{t('اكتب أول منشور', 'Écrire la première')}</Button>}</Empty>} /></>
        : tab === 'about' ? <ol className="px-4 py-2">{rules.split('\n').filter(Boolean).map((r, i) => <li key={i} className="flex gap-3 border-b border-line py-3"><span className="font-semibold tabular-nums text-brand-ink">{i + 1}</span><Rich text={r} /></li>)}{!rules && <Empty title={t('لم تُكتب قوانين بعد', 'Aucune règle définie')} />}</ol>
        : <Members key={tab} g={g} state={tab === 'pending' ? 'pending' : 'active'} />}
      <MenuSheet open={menu} onClose={() => setMenu(false)} title={name} items={[
        g.role && { icon: <UserPlus size={20} />, label: t('دعوة شخص', 'Inviter quelqu’un'), run: () => setInv(true) },
        g.role && { icon: <Link2 size={20} />, label: t('نسخ رابط الدعوة', 'Copier le lien d’invitation'), run: () => copy(link, t('نُسخ الرابط', 'Lien copié')) },
        adm && { icon: <Settings size={20} />, label: t('إعدادات المجموعة', 'Réglages du groupe'), run: () => setForm(true) },
        !mod && { icon: <Flag size={20} />, label: t('إبلاغ عن المجموعة', 'Signaler le groupe'), run: () => useStore.setState({ report: { type: 'group', id: String(g.id) } }) },
        g.role && { icon: <LogOut size={20} className="flip" />, label: g.role === 'owner' && g.members < 2 ? t('حذف المجموعة', 'Supprimer le groupe') : t('مغادرة المجموعة', 'Quitter le groupe'), danger: true, run: () => setLeave(true) }]} />
      <GroupForm open={form} onClose={() => setForm(false)} g={g} onSaved={(x) => qc.setQueryData(['group', slug], x)} />
      <Confirm open={leave} onClose={() => setLeave(false)} title={t('مغادرة المجموعة؟', 'Quitter le groupe ?')} text={g.role === 'owner' && g.members < 2 ? t('أنت العضو الوحيد، لذلك ستُحذف المجموعة ومنشوراتها.', 'Vous êtes seul : le groupe et ses publications seront supprimés.') : t('ستخرج من دردشتها أيضًا.', 'Vous quitterez aussi sa discussion.')} action={t('مغادرة', 'Quitter')} onYes={() => run(async () => { await rpc('group_leave', { p_slug: slug }); await qc.invalidateQueries({ queryKey: ['groups'] }); qc.removeQueries({ queryKey: ['group', slug] }); nav('/groups'); })} />
      <PeoplePick open={inv} onClose={() => setInv(false)} title={t('دعوة إلى المجموعة', 'Inviter dans le groupe')} action={t('إرسال الدعوة', 'Envoyer')} onDone={(ids) => run(async () => { for (const u of ids) await rpc('group_invite', { p_slug: slug, p_user: u.id }); setInv(false); }, t('أُرسلت الدعوة', 'Invitation envoyée'))} />
    </>
  );
}
function Members({ g, state }: { g: Group; state: string }) {
  const { t, ar } = useT(); const me = useStore((s) => s.me); const key = ['gm', g.slug, state]; const q = useQuery({ queryKey: key, queryFn: () => rpc<Mem[]>('group_members_list', { p_slug: g.slug, p_state: state }) }); const [sel, setSel] = useState<Mem | null>(null); const { run } = useAct();
  const rk = ['member', 'moderator', 'admin', 'owner']; const mine = rk.indexOf(g.role ?? 'member'); const can = (m: Mem) => mine > 0 && m.id !== me?.id && rk.indexOf(m.group_role) < mine;
  const act = (m: Mem, a: string) => () => void run(async () => { await rpc('group_member_action', { p_slug: g.slug, p_user: m.id, p_action: a }); await Promise.all([qc.invalidateQueries({ queryKey: ['gm', g.slug] }), qc.invalidateQueries({ queryKey: ['group', g.slug] })]); });
  if (q.isPending) return <RowSkeleton />; if (q.isError) return <Failed error={errorText(q.error)} retry={() => q.refetch()} />;
  if (!q.data.length) return <Empty title={state === 'pending' ? t('لا طلبات انضمام', 'Aucune demande') : t('لا أعضاء بعد', 'Aucun membre')} />;
  return <div className="py-2">{q.data.map((m) => <Person key={m.id} u={m} sub={m.group_role !== 'member' ? ROLE[m.group_role][ar ? 0 : 1] : undefined}>{state === 'pending' ? <><Button size="sm" onClick={act(m, 'approve')}>{t('قبول', 'Accepter')}</Button><Button size="sm" v="line" onClick={act(m, 'reject')}>{t('رفض', 'Refuser')}</Button></> : can(m) && <IconBtn label={t('إدارة العضو', 'Gérer')} onClick={() => setSel(m)}><MoreHorizontal size={19} /></IconBtn>}</Person>)}
    <MenuSheet open={!!sel} onClose={() => setSel(null)} title={sel?.name ?? ''} items={sel ? [
      mine >= 2 && sel.group_role !== 'moderator' && { icon: null, label: t('تعيين مشرفًا', 'Nommer modérateur'), run: act(sel, 'moderator') }, mine >= 3 && sel.group_role !== 'admin' && { icon: null, label: t('تعيين مديرًا', 'Nommer admin'), run: act(sel, 'admin') }, mine >= 2 && sel.group_role !== 'member' && { icon: null, label: t('إعادته عضوًا عاديًا', 'Retirer son rôle'), run: act(sel, 'member') }, mine === 3 && { icon: null, label: t('نقل الملكية إليه', 'Lui transférer la propriété'), danger: true, run: act(sel, 'transfer') }, { icon: null, label: t('إزالة من المجموعة', 'Retirer du groupe'), danger: true, run: act(sel, 'remove') }, { icon: null, label: t('حظر من المجموعة', 'Bannir du groupe'), danger: true, run: act(sel, 'ban') }] : []} /></div>;
}
export function JoinPage() {
  const { code = '' } = useParams(); const { t, ar } = useT(); const nav = useNavigate(); const { busy, run } = useAct(); const q = useQuery({ queryKey: ['invite', code], queryFn: () => rpc<Group | null>('group_by_invite', { p_code: code }) }); const g = q.data;
  useEffect(() => { if (g?.state === 'active') nav(`/g/${g.slug}`, { replace: true }); }, [g, nav]);
  return <><Head title={t('دعوة إلى مجموعة', 'Invitation')} />{q.isPending ? <RowSkeleton n={1} /> : !g ? <Empty title={t('الرابط غير صالح', 'Lien non valide')} /> : <Empty art={<GroupIcon g={g} size={72} />} title={ar ? g.name : (g.name_fr ?? g.name)} text={ar ? g.description : (g.description_fr ?? g.description)}><Button busy={busy} onClick={() => run(async () => { await rpc('group_join', { p_slug: g.slug, p_code: code }); await qc.invalidateQueries({ queryKey: ['groups'] }); nav(`/g/${g.slug}`, { replace: true }); })}>{t('انضمام', 'Rejoindre')}</Button></Empty>}</>;
}
