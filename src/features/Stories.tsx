import { useQuery } from '@tanstack/react-query';
import { Eye, Flag, Heart, ImagePlus, MoreHorizontal, Plus, SendHorizontal, Trash2, Type, VenetianMask, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { mediaUrl, rpc, upload } from '@/lib/api';
import { qc, useAct } from '@/lib/hooks';
import { compress } from '@/lib/images';
import { ago, count, errorText, useT } from '@/lib/i18n';
import { toast, useStore } from '@/lib/store';
import type { Img, Mini } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { Button, Empty, IconBtn, MenuSheet, Sheet, Spinner } from '@/ui/kit';
import { Name } from '@/ui/Name';
import { Person } from './People';

interface Story { id: number; body: string; image: Img | null; bg: number; anon: boolean; created_at: string; seen: boolean; liked: boolean; likes: number | null; views: number | null }
interface Group { key: string; mine: boolean; seen: boolean; author: Mini | null; can_reply: boolean; items: Story[] }
const BG = ['#256a2e', '#1f4f78', '#7a3b2c', '#5b3568', '#6b5317', '#2b2b36','#1c6763','#634487','#86425e','#714129','#364d83','#475a32'];
const useStories = () => useQuery({ queryKey: ['stories'], queryFn: () => rpc<Group[]>('stories_tray'), staleTime: 30_000, refetchInterval: 180_000 });
const patch = (id: number, f: (s: Story) => Story | null) => qc.setQueryData<Group[]>(['stories'], (d) => d?.map((g) => ({ ...g, items: g.items.flatMap((s) => (s.id === id ? (f(s) ?? []) : s)) })).filter((g) => g.items.length));

export function StoryTray() {
  const { t } = useT(); const me = useStore((s) => s.me); const { data } = useStories(); const [make, setMake] = useState(false); const [view, setView] = useState<{ list: Group[]; at: number } | null>(null);
  const mine = data?.find((g) => g.mine); const others = data?.filter((g) => !g.mine) ?? [];
  const open = (g: Group) => { const list = g.mine ? [g] : others; setView({ list, at: list.indexOf(g) }); };
  const cell = 'tap flex w-[72px] shrink-0 flex-col items-center gap-1.5'; const label = 'w-full truncate text-center text-xs leading-4';
  const ring = (seen: boolean) => `flex rounded-full border-2 p-[3px] ${seen ? 'border-line' : 'border-brand-ink'}`;
  return (
    <section aria-label={t('القصص', 'Stories')} className="native-stories border-b border-line">
      <div className="no-bar flex gap-2.5 overflow-x-auto px-4 py-3">
        <div className={`${cell} relative`}>
          <button type="button" onClick={() => (mine ? open(mine) : setMake(true))} aria-label={mine ? t('عرض قصتك', 'Voir votre story') : t('إضافة قصة', 'Ajouter une story')} className={ring(!mine)}  style={mine ? undefined : { borderStyle: 'dashed' }}><Avatar u={me && { avatar: me.avatar }} size={54} /></button>
          <button type="button" onClick={() => setMake(true)} aria-label={t('قصة جديدة', 'Nouvelle story')} className="tap absolute end-0.5 top-[42px] flex size-6 items-center justify-center rounded-full border-2 border-bg bg-brand text-on-brand"><Plus size={14} strokeWidth={3} /></button>
          <span className={label}>{t('قصتك', 'Votre story')}</span>
        </div>
        {others.map((g) => <button key={g.key} type="button" onClick={() => open(g)} aria-label={t(`قصة ${g.author?.name ?? 'مجهول'}`, `Story de ${g.author?.name ?? 'Anonyme'}`)} className={cell}><span className={ring(g.seen)}><Avatar u={g.author && { avatar: g.author.avatar }} size={54} /></span><span className={`${label} ${g.seen ? 'text-muted' : ''}`}><bdi>{g.author?.name ?? t('مجهول', 'Anonyme')}</bdi></span></button>)}
      </div>
      {make && <StoryMaker onClose={() => setMake(false)} />}
      {view && <StoryViewer list={view.list} start={view.at} onClose={() => { setView(null); void qc.invalidateQueries({ queryKey: ['stories'] }); }} />}
    </section>
  );
}

function useLock(onKey: (e: KeyboardEvent) => void) {
  const k = useRef(onKey); k.current = onKey;
  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; const f = (e: KeyboardEvent) => k.current(e); addEventListener('keydown', f); return () => { document.body.style.overflow = o; removeEventListener('keydown', f); }; }, []);
}
const frame = 'relative flex h-full w-full flex-col overflow-hidden text-white md:h-[min(860px,94dvh)] md:max-w-[430px] md:rounded-xl';
const big = (s: string) => (s.length < 60 ? 'text-[32px] leading-[1.5]' : s.length < 140 ? 'text-[26px] leading-[1.55]' : 'text-xl leading-9');

export function StoryMaker({ onClose }: { onClose: () => void }) {
  const { t } = useT(); const me = useStore((s) => s.me)!; const [text, setText] = useState(''); const [bg, setBg] = useState(0); const [pic, setPic] = useState<{ file: File; url: string } | null>(null); const [anon, setAnon] = useState(false); const [p, setP] = useState<number | null>(null); const [err, setErr] = useState(''); const inp = useRef<HTMLInputElement>(null);
  useLock((e) => { if (e.key === 'Escape' && p === null) onClose(); });
  useEffect(() => () => { if (pic) URL.revokeObjectURL(pic.url); }, [pic]);
  const send = async () => {
    setErr(''); setP(0);
    try {
      let images: Img[] = [];
      if (pic) { const { blob, w, h } = await compress(pic.file, 1600, 700_000); images = [{ path: await upload('media', 'p', blob, setP), w, h }]; }
      await rpc('story_create', { p: { body: text, bg, anon, images } });
      await qc.invalidateQueries({ queryKey: ['stories'] }); void qc.invalidateQueries({ queryKey: ['feed', 'story'] }); toast(t('نُشرت قصتك، وتختفي بعد 24 ساعة', 'Story publiée, visible 24 heures')); onClose();
    } catch (e) { setErr(errorText(e)); setP(null); }
  };
  return createPortal(
    <div role="dialog" aria-modal aria-label={t('قصة جديدة', 'Nouvelle story')} className="fixed inset-0 z-[45] flex items-center justify-center bg-black/90">
      <div className={frame} style={{ background: pic ? '#000' : BG[bg] }}>
        {pic && <img src={pic.url} alt="" className="absolute inset-0 size-full object-contain" />}
        <div className="relative flex items-center gap-2 p-3 pt-[max(12px,env(safe-area-inset-top))]"><IconBtn label={t('إغلاق', 'Fermer')} disabled={p !== null} onClick={onClose} className="bg-black/35 text-white"><X size={21} /></IconBtn><span className="flex-1" /><button type="button" aria-pressed={anon} onClick={() => { if(!anon && bg>5)setBg(0);setAnon(!anon); }} className="tap flex h-10 max-w-52 items-center gap-2 rounded-lg bg-black/35 px-3 text-sm font-semibold">{anon ? <VenetianMask size={17} /> : <Avatar u={{ avatar: me.avatar }} size={22} />}<span className="truncate">{anon ? t('مجهول', 'Anonyme') : me.name}</span></button></div>
        <div className={`relative flex min-h-0 flex-1 px-6 ${pic ? 'items-end pb-3' : 'items-center'}`}><textarea autoFocus={!pic} dir="auto" maxLength={300} rows={pic ? 2 : 6} value={text} onChange={(e) => setText(e.target.value)} aria-label={t('نص القصة', 'Texte de la story')} placeholder={pic ? t('أضف وصفًا', 'Ajouter une légende') : t('اكتب شيئًا', 'Écrivez quelque chose')} className={`w-full resize-none text-center font-semibold placeholder:text-white/70 ${pic ? 'rounded-lg bg-black/55 px-3 py-2 text-lg leading-7' : `bg-transparent ${big(text)}`}`} /></div>
        {err && <p role="alert" className="relative mx-4 mb-2 rounded-lg bg-black/70 px-3 py-2 text-sm">{err}</p>}
        <div className="relative flex items-center gap-2 p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <input ref={inp} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPic({ file: f, url: URL.createObjectURL(f) }); }} />
          <IconBtn label={pic ? t('تغيير الصورة', 'Changer l’image') : t('إضافة صورة', 'Ajouter une image')} onClick={() => inp.current?.click()} className="bg-black/35 text-white"><ImagePlus size={21} /></IconBtn>
          {pic ? <IconBtn label={t('قصة نصية', 'Story texte')} onClick={() => setPic(null)} className="bg-black/35 text-white"><Type size={20} /></IconBtn> : <div className="no-bar flex min-w-0 flex-1 gap-1.5 overflow-x-auto">{BG.slice(0,me.premium&&!anon?BG.length:6).map((c, i) => <button key={c} type="button" aria-label={t(`خلفية ${i + 1}`, `Fond ${i + 1}`)} aria-pressed={bg === i} onClick={() => setBg(i)} style={{ background: c }} className={`size-7 rounded-full border-2 ${bg === i ? 'border-white' : 'border-white/35'}`} />)}</div>}
          <span className="flex-1" /><button type="button" disabled={p !== null || (!pic && !text.trim())} onClick={send} className="btn h-11 bg-white! px-5 text-[15px] text-[#15151b] disabled:opacity-50">{p !== null ? (pic && p < 1 ? `${Math.round(p * 100)}%` : <Spinner size={17} />) : t('نشر', 'Publier')}</button>
        </div>
      </div>
    </div>, document.body);
}

export function StoryViewer({ list: initial, start, onClose }: { list: Group[]; start: number; onClose: () => void }) {
  const { t, ar } = useT(); const [list, setList] = useState(initial); const first = (g: Group) => { const i = g.items.findIndex((s) => !s.seen); return g.mine || i < 0 ? 0 : i; };
  const [gi, setGi] = useState(start); const [si, setSi] = useState(first(initial[start])); const [prog, setProg] = useState(0); const [hold, setHold] = useState(false); const [loaded, setLoaded] = useState(0); const [menu, setMenu] = useState(false); const [who, setWho] = useState(false); const [reply, setReply] = useState(''); const [typing, setTyping] = useState(false); const { busy, run } = useAct(); const report = useStore((s) => s.report);
  const g = list[gi], s = g.items[si];
  // remembers which image has loaded: a cached one can finish before any effect runs
  const ready = !s.image || loaded === s.id; const paused = hold || menu || who || typing || busy || !!report || !ready; const down = useRef(0);
  const next = () => { if (si + 1 < g.items.length) setSi(si + 1); else if (gi + 1 < list.length) { setGi(gi + 1); setSi(first(list[gi + 1])); } else onClose(); };
  const prev = () => { if (si > 0) setSi(si - 1); else if (gi > 0) { setGi(gi - 1); setSi(0); } else setProg(0); };
  useLock((e) => { if (menu || who || report || typing) return; if (e.key === 'Escape') onClose(); if (e.key === (ar ? 'ArrowLeft' : 'ArrowRight')) next(); if (e.key === (ar ? 'ArrowRight' : 'ArrowLeft')) prev(); if (e.key === ' ') { e.preventDefault(); setHold((h) => !h); } });
  useEffect(() => { setProg(0); setReply(''); if (!g.mine) { rpc('story_seen', { p_id: s.id }).catch(() => undefined); patch(s.id, (x) => ({ ...x, seen: true })); } }, [s.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = useRef(next); go.current = next; const ms = s.image ? 6000 : Math.min(12000, 4500 + s.body.length * 45);
  useEffect(() => { if (paused) return; let last = performance.now(), f = 0; const tick = (n: number) => { const d = n - last; last = n; setProg((p) => Math.min(1, p + Math.min(d, 100) / ms)); f = requestAnimationFrame(tick); }; f = requestAnimationFrame(tick); return () => cancelAnimationFrame(f); }, [paused, ms, s.id]);
  useEffect(() => { if (prog >= 1) go.current(); }, [prog]);
  const upd = (f: (x: Story) => Story) => setList((l) => l.map((x) => ({ ...x, items: x.items.map((y) => (y.id === s.id ? f(y) : y)) })));
  const like = async () => { const on = !s.liked; upd((x) => ({ ...x, liked: on })); try { await rpc('like_post', { p_id: s.id, p_on: on }); } catch (e) { upd((x) => ({ ...x, liked: !on })); toast(errorText(e), 'error'); } };
  const answer = () => run(async () => { const c = await rpc<string>('conv_dm', { p_user: g.author!.id }); await rpc('message_send', { p_conv: c, p_kind: 'text', p_body: `${t('رد على قصتك', 'Réponse à votre story')}${s.body ? ` «${s.body.slice(0, 60)}»` : ''}:\n${reply.trim()}` }); (document.activeElement as HTMLElement | null)?.blur(); setReply(''); setTyping(false); }, t('أُرسل ردّك في رسالة خاصة', 'Réponse envoyée en message privé'));
  const del = () => run(async () => { await rpc('delete_post', { p_id: s.id }); patch(s.id, () => null); const items = g.items.filter((x) => x.id !== s.id); if (!items.length) return onClose(); setList((l) => l.map((x, i) => (i === gi ? { ...x, items } : x))); setSi(Math.min(si, items.length - 1)); }, t('حُذفت القصة', 'Story supprimée'));
  const zone = (side: 'start' | 'end', f: () => void, l: string) => <button type="button" aria-label={l} className={`absolute inset-y-0 ${side === 'start' ? 'start-0 w-[32%]' : 'end-0 w-[68%]'} outline-none`} onContextMenu={(e) => e.preventDefault()} onPointerDown={() => { down.current = Date.now(); setHold(true); }} onPointerUp={() => setHold(false)} onPointerLeave={() => setHold(false)} onPointerCancel={() => setHold(false)} onClick={() => { if (Date.now() - down.current < 350 || !down.current) f(); }} />;
  return createPortal(
    <div role="dialog" aria-modal aria-label={t('القصص', 'Stories')} className="fixed inset-0 z-[45] flex items-center justify-center bg-black/95">
      <div className={frame} style={{ background: s.image ? '#000' : BG[s.bg] ?? BG[0] }}>
        <div className="relative min-h-0 flex-1 select-none">
          {s.image ? <><img key={s.id} src={mediaUrl(s.image.path)} alt={s.body} onLoad={() => setLoaded(s.id)} onError={() => setLoaded(s.id)} className="absolute inset-0 size-full object-contain" />{!ready && <span className="absolute inset-0 flex items-center justify-center"><Spinner size={28} /></span>}{s.body && <p dir="auto" className="absolute inset-x-0 bottom-0 max-h-[45%] overflow-hidden whitespace-pre-wrap break-words bg-black/60 px-5 py-4 text-center text-[17px] leading-7">{s.body}</p>}</>
            : <div className="absolute inset-0 flex items-center justify-center overflow-hidden px-7 pb-6 pt-24"><p dir="auto" className={`max-h-full whitespace-pre-wrap break-words text-center font-semibold [overflow-wrap:anywhere] ${big(s.body)}`}>{s.body}</p></div>}
          {zone('start', prev, t('القصة السابقة', 'Story précédente'))}{zone('end', next, t('القصة التالية', 'Story suivante'))}
          <div className="pointer-events-none absolute inset-x-0 top-0 bg-black/30 px-3 pb-2.5 pt-[max(10px,env(safe-area-inset-top))]">
            <div className="flex gap-1">{g.items.map((x, i) => <span key={x.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35"><span className="block h-full bg-white" style={{ width: `${i < si ? 100 : i === si ? prog * 100 : 0}%` }} /></span>)}</div>
            <div className="pointer-events-auto mt-2.5 flex items-center gap-2.5" style={{ '--brand-ink': '#fff' } as React.CSSProperties}>{g.author && !s.anon ? <Link to={`/u/${g.author.username}`} onClick={onClose} className="flex min-w-0 items-center gap-2.5"><Avatar u={{ avatar: g.author.avatar }} size={36} /><Name u={g.author} className="text-[15px]" /></Link> : <><Avatar u={null} size={36} /><Name u={null} className="text-[15px]" /></>}<span className="shrink-0 text-[13px] text-white/85">{ago(s.created_at)}</span><span className="flex-1" /><IconBtn label={t('خيارات القصة', 'Options')} onClick={() => setMenu(true)} className="text-white"><MoreHorizontal size={21} /></IconBtn><IconBtn label={t('إغلاق', 'Fermer')} onClick={onClose} className="text-white"><X size={22} /></IconBtn></div>
          </div>
        </div>
        <div className="flex min-h-16 items-center gap-2 bg-black/45 px-3 py-2.5 pb-[max(10px,env(safe-area-inset-bottom))]">
          {g.mine ? <button type="button" onClick={() => setWho(true)} className="tap flex h-10 items-center gap-2 rounded-lg px-2 text-[15px] font-medium"><Eye size={20} />{s.views ? count(s.views, 'مشاهدة واحدة', 'مشاهدتان', 'مشاهدات', 'مشاهدة', 'vue', 'vues') : t('لا مشاهدات بعد', 'Aucune vue')}{!!s.likes && <span className="ms-2 inline-flex items-center gap-1.5"><Heart size={17} fill="currentColor" />{s.likes}</span>}</button> : <>
            {g.can_reply ? <form className="flex min-w-0 flex-1 items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (reply.trim()) void answer(); }}><input dir="auto" value={reply} maxLength={500} onFocus={() => setTyping(true)} onBlur={() => setTyping(!!reply.trim())} onChange={(e) => setReply(e.target.value)} aria-label={t('اكتب ردًا خاصًا', 'Répondre en privé')} placeholder={t('اكتب ردًا خاصًا', 'Répondre en privé')} className="h-11 min-w-0 flex-1 rounded-lg border border-white/45 bg-transparent px-3.5 placeholder:text-white/75" />{reply.trim() && <button type="submit" disabled={busy} aria-label={t('إرسال', 'Envoyer')} className="btn btn-solid size-11">{busy ? <Spinner size={16} /> : <SendHorizontal size={18} className="flip" />}</button>}</form> : <span className="flex-1 px-1 text-sm text-white/80">{g.author ? t('الردود مغلقة لدى هذا الحساب', 'Ce compte n’accepte pas de réponse') : t('قصة مجهولة', 'Story anonyme')}</span>}
            <IconBtn label={t('إعجاب بالقصة', 'J’aime cette story')} aria-pressed={s.liked} onClick={like} className={s.liked ? 'text-henna' : 'text-white'}><Heart size={25} fill={s.liked ? 'currentColor' : 'none'} /></IconBtn></>}
        </div>
      </div>
      <MenuSheet open={menu} onClose={() => setMenu(false)} title={t('خيارات القصة', 'Options de la story')} items={[g.mine && { icon: <Trash2 size={20} />, label: t('حذف القصة', 'Supprimer la story'), danger: true, run: () => void del() }, !g.mine && { icon: <Flag size={20} />, label: t('إبلاغ عن القصة', 'Signaler la story'), run: () => useStore.setState({ report: { type: 'post', id: String(s.id) } }) }]} />
      {g.mine && <Viewers open={who} onClose={() => setWho(false)} s={s} />}
    </div>, document.body);
}
function Viewers({ open, onClose, s }: { open: boolean; onClose: () => void; s: Story }) {
  const { t } = useT(); const q = useQuery({ queryKey: ['viewers', s.id], enabled: open, staleTime: 0, queryFn: () => rpc<{ total: number; people: (Mini & { liked: boolean })[] }>('story_viewers', { p_id: s.id }) }); const d = q.data; const hidden = d ? d.total - d.people.length : 0;
  return <Sheet open={open} onClose={onClose} title={t('من شاهد قصتك', 'Vues de votre story')}><div className="-mx-4 min-h-40">{!d ? <div className="flex justify-center py-8"><Spinner /></div> : !d.total ? <Empty title={t('لم يشاهدها أحد بعد', 'Personne ne l’a encore vue')} /> : <>{d.people.map((u) => <Person key={u.id} u={u}>{u.liked && <Heart size={18} fill="currentColor" className="text-henna" />}</Person>)}{hidden > 0 && <p className="px-4 py-3 text-sm text-muted">{s.anon ? t(`شاهدها ${d.total}. لا تظهر الأسماء في القصص المجهولة.`, `Vue par ${d.total}. Pas de noms pour les stories anonymes.`) : t(`و${hidden} ممن يخفون مشاهداتهم.`, `Et ${hidden} qui masquent leurs vues.`)}</p>}</>}</div></Sheet>;
}
export function AddStory() { const { t } = useT(); const [on, set] = useState(false); return <><Button size="sm" className="me-2" onClick={() => set(true)}>{t('إضافة قصة', 'Ajouter')}</Button>{on && <StoryMaker onClose={() => set(false)} />}</>; }
