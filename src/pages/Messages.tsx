import { useQuery } from '@tanstack/react-query';
import { Archive, ArrowLeft, BellOff, Mic, Image as Img, PenSquare, Pin, Search, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { PeoplePick } from '@/features/PeoplePick';
import { rpc } from '@/lib/api';
import { qc, useAct, useDebounced } from '@/lib/hooks';
import { ago, errorText, tr, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Conv, Message } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { GroupIcon } from '@/ui/icons';
import { Button, Dot, Empty, Failed, Head, IconBtn, MenuSheet, RowSkeleton, Tabs } from '@/ui/kit';
import Chat from './Chat';

export const useConvs = () => useQuery({ queryKey: ['convs'], queryFn: () => rpc<Conv[]>('conv_list') });
export const convName = (c: Conv) => (c.peer ? c.peer.name : c.kind === 'dm' ? tr('حساب محذوف', 'Compte supprimé') : (tr(c.title ?? '', c.title_fr ?? c.title ?? '')));
export const isOnline = (s?: string | null) => !!s && Date.now() - +new Date(s) < 130_000;
export function ConvAvatar({ c, size = 50 }: { c: Conv; size?: number }) {
  if (c.kind !== 'dm') return <GroupIcon g={{ icon: c.icon, hue: c.hue }} size={size} />;
  return <span className="relative flex shrink-0">{c.peer ? <Avatar u={c.peer} size={size} /> : <Avatar u={null} size={size} />}{isOnline(c.peer?.last_seen) && <span className="absolute bottom-0 end-0 size-3.5 rounded-full border-[2.5px] border-bg bg-acacia" />}</span>;
}
const preview = (m: Message | null, me?: string, group?: boolean) => {
  if (!m) return tr('لا رسائل بعد', 'Aucun message');
  const who = m.sender?.id === me ? tr('أنت: ', 'Vous : ') : group && m.sender ? `${m.sender.name}: ` : '';
  if (m.deleted) return who + tr('رسالة محذوفة', 'Message supprimé');
  return <>{who}{m.kind === 'voice' ? <><Mic size={14} className="me-1 inline" />{tr('رسالة صوتية', 'Message vocal')}</> : m.kind === 'image' ? <><Img size={14} className="me-1 inline" />{m.body || tr('صورة', 'Photo')}</> : m.body}</>;
};
export default function Messages() {
  const { id } = useParams();
  return <div className="flex md:h-dvh"><div className={`min-w-0 flex-1 border-line md:max-w-[340px] md:overflow-y-auto md:border-e ${id ? 'hidden md:block' : ''}`}><List active={id} /></div><div className={`min-w-0 flex-1 ${id ? '' : 'hidden md:flex'}`}>{id ? <Chat key={id} id={id} /> : <div className="m-auto"><Pick /></div>}</div></div>;
}
const Pick = () => { const { t } = useT(); return <Empty title={t('اختر محادثة', 'Choisissez une conversation')} text={t('أو ابدأ واحدة جديدة من أعلى القائمة.', 'Ou commencez-en une depuis la liste.')} />; };
function List({ active }: { active?: string }) {
  const { t } = useT(); const me = useStore((s) => s.me); const nav = useNavigate(); const r = useConvs(); const [want, setTab] = useState<'all' | 'req' | 'arch'>('all'); const [text, setText] = useState(''); const q = useDebounced(text.trim(), 350); const [neu, setNeu] = useState<null | 'menu' | 'dm' | 'group'>(null); const { run } = useAct();
  const found = useQuery({ queryKey: ['msgsearch', q], queryFn: () => rpc<(Message & { conv: Conv })[]>('messages_search', { p_q: q }), enabled: q.length > 1 });
  const all = r.data ?? []; const req = all.filter((c) => c.state === 'request'); const arch = all.filter((c) => c.archived && c.state === 'active'); const tab = want === 'req' && !req.length ? 'all' : want; const list = tab === 'req' ? req : tab === 'arch' ? arch : all.filter((c) => !c.archived && c.state === 'active');
  return (
    <>
      <Head back={false} bare title={t('الرسائل', 'Messages')}><IconBtn label={t('محادثة جديدة', 'Nouvelle conversation')} onClick={() => setNeu('menu')}><PenSquare size={21} /></IconBtn></Head>
      <label className="native-search mx-3 mb-3 flex h-12 items-center gap-2.5 rounded-xl bg-surface px-4"><Search size={17} className="text-muted" /><input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('ابحث في رسائلك', 'Rechercher dans vos messages')} aria-label={t('ابحث في رسائلك', 'Rechercher dans vos messages')} className="min-w-0 flex-1 bg-transparent" /></label>
      {q.length > 1 ? (found.isPending ? <RowSkeleton /> : found.data?.length ? found.data.map((m) => <Link key={m.id} to={`/messages/${m.conv_id}?m=${m.id}`} className="flex gap-3 px-4 py-2.5 hover:bg-surface"><ConvAvatar c={m.conv} size={44} /><span className="min-w-0 flex-1"><span className="flex justify-between gap-2"><span className="truncate font-semibold">{convName(m.conv)}</span><span className="text-[13px] text-muted">{ago(m.created_at)}</span></span><span className="line-clamp-2 text-sm text-muted">{m.body}</span></span></Link>) : <Empty title={t('لا رسائل مطابقة', 'Aucun message trouvé')} />) : <>
        {(req.length > 0 || arch.length > 0 || tab !== 'all') && <Tabs value={tab} onChange={setTab} fill tabs={[['all', t('المحادثات', 'Discussions')], ['req', t('الطلبات', 'Demandes'), req.length], ['arch', t('الأرشيف', 'Archives')]]} />}
        {r.isPending ? <RowSkeleton /> : r.isError && !r.data ? <Failed error={errorText(r.error)} retry={() => r.refetch()} /> : !list.length ? <Empty title={tab === 'req' ? t('لا طلبات مراسلة', 'Aucune demande') : tab === 'arch' ? t('الأرشيف فارغ', 'Aucune archive') : t('لا محادثات بعد', 'Aucune conversation')} text={tab === 'all' ? t('راسل شخصًا تتابعه أو أنشئ محادثة جماعية.', 'Écrivez à quelqu’un ou créez un groupe.') : undefined}>{tab === 'all' && <Button size="sm" onClick={() => setNeu('dm')}>{t('ابدأ محادثة', 'Commencer')}</Button>}</Empty> : list.map((c) => (
          <Link key={c.id} to={`/messages/${c.id}`} className={`native-conversation tap flex items-center gap-3 px-4 py-3 ${active === c.id ? 'bg-soft' : 'hover:bg-surface'}`}>
            <ConvAvatar c={c} /><span className="min-w-0 flex-1"><span className="flex items-center gap-1.5"><bdi className="truncate font-semibold">{convName(c)}</bdi>{c.muted && <BellOff size={13} className="shrink-0 text-muted" />}<span className="flex-1" /><span className={`shrink-0 text-[13px] ${c.unread ? 'text-brand-ink' : 'text-muted'}`}>{c.last && ago(c.last.created_at)}</span></span>
              <span className="flex items-center gap-2"><span dir="auto" className={`min-w-0 flex-1 truncate text-start text-sm ${c.unread ? 'font-medium' : 'text-muted'}`}>{preview(c.last, me?.id, c.kind !== 'dm')}</span>{c.pinned && <Pin size={14} className="shrink-0 text-muted" />}<Dot n={c.unread} className={`bg-brand! text-on-brand! ${c.muted ? 'opacity-50' : ''}`} /></span></span></Link>))}
        {tab === 'all' && arch.length > 0 && <button type="button" onClick={() => setTab('arch')} className="flex w-full items-center gap-3 px-4 py-3 text-sm text-muted"><Archive size={18} />{t('المحادثات المؤرشفة', 'Conversations archivées')}<ArrowLeft size={16} className="ms-auto ltr:rotate-180" /></button>}
      </>}
      <MenuSheet open={neu === 'menu'} onClose={() => setNeu((x) => (x === 'menu' ? null : x))} title={t('محادثة جديدة', 'Nouvelle conversation')} items={[{ icon: <PenSquare size={20} />, label: t('مراسلة شخص', 'Écrire à quelqu’un'), run: () => setNeu('dm') }, { icon: <Users size={20} />, label: t('محادثة جماعية', 'Conversation de groupe'), run: () => setNeu('group') }]} />
      <PeoplePick single open={neu === 'dm'} onClose={() => setNeu(null)} title={t('مراسلة شخص', 'Écrire à quelqu’un')} onDone={([u]) => run(async () => { const c = await rpc<string>('conv_dm', { p_user: u.id }); setNeu(null); nav(`/messages/${c}`); })} />
      <PeoplePick withTitle open={neu === 'group'} onClose={() => setNeu(null)} title={t('محادثة جماعية', 'Conversation de groupe')} action={t('إنشاء', 'Créer')} onDone={(u, title) => run(async () => { const c = await rpc<string>('conv_create', { p_title: title, p_users: u.map((x) => x.id) }); setNeu(null); await qc.invalidateQueries({ queryKey: ['convs'] }); nav(`/messages/${c}`); })} />
    </>
  );
}
