import { useQuery } from '@tanstack/react-query';
import { Ban, Copy, Flag, MoreHorizontal, Share, TriangleAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ShareSheet } from './Profile';
import { rpc } from '@/lib/api';
import { copy, qc, useAct } from '@/lib/hooks';
import { ago, errorText, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Me } from '@/lib/types';
import { Button, Empty, Failed, Head, IconBtn, MenuSheet, RowSkeleton } from '@/ui/kit';
interface Ask { id: number; body: string; flagged: boolean; created_at: string }
export default function InboxPage() {
  const { t } = useT(); const me = useStore((s) => s.me)!; const { busy, run } = useAct(); const q = useQuery({ queryKey: ['asks'], queryFn: () => rpc<Ask[]>('asks_list') }); const [sel, setSel] = useState<Ask | null>(null); const [sh, setSh] = useState(false); const [show, setShow] = useState(new Set<number>()); const url = `${location.origin}/ask/${me.username}`; const on = !!me.settings.inbox;
  const gone = (id: number) => { qc.setQueryData<Ask[]>(['asks'], (d) => d?.filter((x) => x.id !== id)); void qc.invalidateQueries({ queryKey: ['badges'] }); };
  return (
    <>
      <Head title={t('صندوق الصراحة', 'Boîte à questions')} />
      <section className="bg-brand px-5 py-6 text-on-brand"><h2 className="text-xl font-bold leading-8 text-balance">{t('دع الناس يسألونك دون أسماء', 'Laissez-vous poser des questions sans nom')}</h2><p className="mt-1 text-sm opacity-90">{t('ضع رابطك في حالة واتساب أو على فيسبوك. تصلك الأسئلة هنا، وتنشر ما تختار الإجابة عنه.', 'Mettez votre lien en statut WhatsApp ou sur Facebook. Vous publiez les réponses de votre choix.')}</p>
        {on ? <div className="mt-4 flex gap-2"><button type="button" onClick={() => copy(url, t('نُسخ الرابط', 'Lien copié'))} className="tap flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full bg-white/15 px-4 text-sm"><Copy size={16} className="shrink-0" /><bdi dir="ltr" className="truncate">{url.replace(/^https?:\/\//, '')}</bdi></button><button type="button" onClick={() => setSh(true)} className="tap flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-semibold text-[#4a2db0]"><Share size={16} />{t('مشاركة', 'Partager')}</button></div>
          : <button type="button" disabled={busy} onClick={() => run(async () => useStore.setState({ me: await rpc<Me>('update_settings', { p: { inbox: true } }) }), t('فُتح الصندوق', 'Boîte ouverte'))} className="tap mt-4 h-10 rounded-full bg-white px-5 text-sm font-semibold text-[#4a2db0]">{t('فتح الصندوق', 'Ouvrir la boîte')}</button>}</section>
      {q.isPending ? <RowSkeleton n={3} /> : q.isError ? <Failed error={errorText(q.error)} retry={() => q.refetch()} /> : !q.data.length ? <Empty title={t('لا أسئلة جديدة', 'Aucune nouvelle question')} text={on ? t('شارك رابطك لتصلك الأسئلة.', 'Partagez votre lien pour en recevoir.') : t('الصندوق مغلق الآن.', 'La boîte est fermée.')} /> : q.data.map((a) => { const hide = a.flagged && !show.has(a.id); return (
        <div key={a.id} className="veil border-b border-line py-3.5 pe-2 ps-5"><div className="flex items-start gap-2"><div className="min-w-0 flex-1">{hide ? <p className="flex items-center gap-2 text-sm text-muted"><TriangleAlert size={16} />{t('أخفينا رسالة قد تكون مسيئة.', 'Message potentiellement blessant masqué.')}<button type="button" onClick={() => setShow(new Set(show).add(a.id))} className="font-medium text-brand-ink">{t('إظهار', 'Afficher')}</button></p> : <p dir="auto" className="whitespace-pre-wrap break-words text-[17px] font-medium leading-7">{a.body}</p>}<p className="text-[13px] text-muted">{ago(a.created_at)}</p></div><IconBtn label={t('خيارات', 'Options')} onClick={() => setSel(a)}><MoreHorizontal size={19} /></IconBtn></div>{!hide && <Button size="sm" className="mt-2" onClick={() => useStore.setState({ composer: { kind: 'ask', ask: a } })}>{t('أجب وانشر', 'Répondre et publier')}</Button>}</div>); })}
      <MenuSheet open={!!sel} onClose={() => setSel(null)} title={t('خيارات السؤال', 'Options')} items={sel ? [{ icon: <Trash2 size={20} />, label: t('حذف', 'Supprimer'), run: () => void run(async () => { await rpc('ask_delete', { p_id: sel.id }); gone(sel.id); }) }, { icon: <Flag size={20} />, label: t('إبلاغ', 'Signaler'), run: () => useStore.setState({ report: { type: 'ask', id: String(sel.id) } }) }, { icon: <Ban size={20} />, label: t('منع المرسل من الكتابة إليك', 'Bloquer cet expéditeur'), danger: true, run: () => void run(async () => { await rpc('ask_block', { p_id: sel.id }); gone(sel.id); }, t('لن تصلك أسئلته بعد الآن', 'Vous n’en recevrez plus')) }] : []} />
      <ShareSheet open={sh} onClose={() => setSh(false)} url={url} name={t(`اسأل ${me.name}`, `Une question pour ${me.name}`)} p={me} />
    </>
  );
}
