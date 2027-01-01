import { useQuery } from '@tanstack/react-query';
import { Archive, Ban, BellOff, Check, CheckCheck, ChevronDown, Clock, Copy, CircleAlert, Eraser, Flag, ImagePlus, LogOut, MoreHorizontal, Pencil, Pin, Reply, Search, SendHorizontal, Trash2, UserPlus, Users, X } from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Person } from '@/features/People';
import { PeoplePick } from '@/features/PeoplePick';
import { Viewer } from '@/features/PostItem';
import { Rich } from '@/features/Rich';
import { Recorder, VoiceNote } from '@/features/Voice';
import { chatFile, rpc, upload } from '@/lib/api';
import { copy, qc, useAct, useDebounced, useTick } from '@/lib/hooks';
import { compress } from '@/lib/images';
import { ago, clock, count, date, errorText, tr, useT } from '@/lib/i18n';
import { useTopic } from '@/lib/realtime';
import { toast, useStore } from '@/lib/store';
import type { Conv, Message } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { Button, Confirm, Empty, Failed, Head, IconBtn, MenuSheet, Sheet, Spinner } from '@/ui/kit';
import { ConvAvatar, convName, isOnline } from './Messages';

const EMO = ['❤️', '😂', '👍', '😮', '😢', '🙏'];
const merge = (a: Message[], b: Message[]) => { const m = new Map(a.filter((x) => !x.pending).map((x) => [x.id, x])); b.forEach((x) => m.set(x.id, x)); return [...[...m.values()].sort((x, y) => x.id - y.id), ...a.filter((x) => x.pending)]; };
export default function Chat({ id }: { id: string }) {
  const { t } = useT(); const me = useStore((s) => s.me)!; const nav = useNavigate(); const [sp, setSp] = useSearchParams(); const { run } = useAct(); useTick(30_000);
  const cq = useQuery({ queryKey: ['conv', id], queryFn: () => rpc<Conv>('conv_get', { p_id: id }) }); const c = cq.data; const reload = () => qc.invalidateQueries({ queryKey: ['conv', id] });
  const [ms, setMs] = useState<Message[] | null>(null); const [more, setMore] = useState(true); const [err, setErr] = useState(''); const loading = useRef(false); const box = useRef<HTMLDivElement>(null); const stick = useRef(true); const anchor = useRef<number | null>(null); const [away, setAway] = useState(false);
  const [text, setText] = useState(''); const [reply, setReply] = useState<Message | null>(null); const [edit, setEdit] = useState<Message | null>(null); const [sel, setSel] = useState<Message | null>(null); const [typing, setTyping] = useState<Record<string, { name: string; at: number }>>({}); const [recs, setRec] = useState(false);
  const [menu, setMenu] = useState(false); const [info, setInfo] = useState(false); const [add, setAdd] = useState(false); const [ask, setAsk] = useState<null | 'clear' | 'leave' | 'block'>(null); const [find, setFind] = useState(false); const ta = useRef<HTMLTextAreaElement>(null); const file = useRef<HTMLInputElement>(null);
  const last = useRef(0); last.current = ms?.filter((m) => !m.pending).at(-1)?.id ?? 0;

  const first = useCallback(async () => { setErr(''); try { const r = await rpc<Message[]>('messages_list', { p_conv: id }); setMs((a) => merge(a ?? [], r)); setMore(r.length === 30); } catch (e) { setErr(errorText(e)); } }, [id]);
  useEffect(() => { void first(); }, [first]);
  const older = async () => { if (loading.current || !more || !ms?.length) return; loading.current = true; try { const r = await rpc<Message[]>('messages_list', { p_conv: id, p_before: ms[0].id }); anchor.current = box.current!.scrollHeight - box.current!.scrollTop; setMs((a) => merge(a ?? [], r)); setMore(r.length === 30); } catch { /* scrolling again retries */ } finally { loading.current = false; } };
  const catchUp = async () => { if (!last.current) return; try { const r = await rpc<Message[]>('messages_list', { p_conv: id, p_after: last.current }); if (r.length) setMs((a) => merge(a ?? [], r)); } catch { /* next reconnection retries */ } };

  // messages come from the database only; the typing channel is the one members may write to
  useTopic(`conv:${id}`, {
    message: (m: Message) => { setMs((a) => (a ? merge(a.filter((x) => !(x.pending && m.sender?.id === me.id && x.body === m.body && x.kind === m.kind && x.kind === 'text')), [m]) : a)); if (m.sender) setTyping((x) => { const y = { ...x }; delete y[m.sender!.id]; return y; }); if (document.visibilityState !== 'visible') rpc('conv_delivered', { p_id: id }).catch(() => undefined); },
    update: (m: Message) => setMs((a) => a && a.map((x) => (x.id === m.id ? m : x))),
    receipt: (r: { user: string; delivered_id: number; read_id: number }) => { if (r.user !== me.id) qc.setQueryData<Conv>(['conv', id], (x) => x?.peer ? { ...x, peer: { ...x.peer, delivered_id: Math.max(x.peer.delivered_id, r.delivered_id), read_id: Math.max(x.peer.read_id, r.read_id) } } : x); },
    accepted: () => void reload(),
  }, () => void catchUp());
  const tch = useTopic(`typing:${id}`, { typing: (p: { id: string; name: string }) => setTyping((x) => ({ ...x, [p.id]: { name: String(p.name).slice(0, 30), at: Date.now() } })) });
  const sent = useRef(0); const pulse = () => { if (Date.now() - sent.current > 2500 && c?.state === 'active') { sent.current = Date.now(); void tch.current?.send({ type: 'broadcast', event: 'typing', payload: { id: me.id, name: me.name } }); } };
  useEffect(() => { if (!Object.keys(typing).length) return; const i = setTimeout(() => setTyping((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => Date.now() - v.at < 4000))), 4100); return () => clearTimeout(i); }, [typing]);

  // read receipts, only while the conversation is really on screen
  const read = useCallback(() => { if (last.current && document.visibilityState === 'visible' && c?.state === 'active') rpc('conv_read', { p_id: id, p_upto: last.current }).then(() => { void qc.invalidateQueries({ queryKey: ['badges'] }); void qc.invalidateQueries({ queryKey: ['convs'] }); }).catch(() => undefined); }, [id, c?.state]);
  const lastId = last.current; useEffect(() => { read(); }, [lastId, read]);
  useEffect(() => { const f = () => { if (document.visibilityState === 'visible') { read(); void catchUp(); } }; document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }); // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => { const b = box.current; if (!b) return; if (anchor.current !== null) { b.scrollTop = b.scrollHeight - anchor.current; anchor.current = null; } else if (stick.current) b.scrollTop = b.scrollHeight; }, [ms, typing]);
  useEffect(() => { const b = box.current; if (!b) return; const o = new ResizeObserver(() => { if (stick.current) b.scrollTop = b.scrollHeight; }); o.observe(b); if (b.firstElementChild) o.observe(b.firstElementChild); return () => o.disconnect(); }, [!!ms]); // eslint-disable-line react-hooks/exhaustive-deps
  const target = sp.get('m'); useEffect(() => { if (!target || !ms) return; const el = document.getElementById(`m${target}`); if (el) { stick.current = false; el.scrollIntoView({ block: 'center' }); el.animate([{ background: 'var(--soft)' }, { background: 'transparent' }], 1800); setSp({}, { replace: true }); } else if (more) void older(); else setSp({}, { replace: true }); }, [target, ms]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const x = ta.current; if (x) { x.style.height = 'auto'; x.style.height = `${Math.min(130, x.scrollHeight)}px`; } }, [text]);

  const push = async (draft: Partial<Message>, go: () => Promise<Message>) => {
    const key = crypto.randomUUID(); stick.current = true;
    const m: Message = { id: Date.now(), conv_id: id, sender: me, kind: 'text', body: '', media: null, deleted: false, created_at: new Date().toISOString(), edited: false, reply: null, reactions: [], ...draft, pending: 'sending', key };
    setMs((a) => [...(a ?? []), m]);
    try { const r = await go(); setMs((a) => merge((a ?? []).filter((x) => x.key !== key), [r])); void qc.invalidateQueries({ queryKey: ['convs'] }); if (c?.state === 'request') void reload(); }
    catch (e) { setMs((a) => (a ?? []).map((x) => (x.key === key ? { ...x, pending: 'failed' } : x))); toast(errorText(e), 'error'); }
  };
  const send = () => {
    const b = text.trim(); if (!b) return;
    if (edit) { const m = edit; setEdit(null); setText(''); void run(async () => { const r = await rpc<Message>('message_edit', { p_id: m.id, p_body: b }); setMs((a) => a && a.map((x) => (x.id === r.id ? r : x))); }); return; }
    const r = reply; setText(''); setReply(null); ta.current?.focus();
    void push({ body: b, reply: r && { id: r.id, name: r.sender?.name ?? null, kind: r.kind, body: r.body } }, () => rpc<Message>('message_send', { p_conv: id, p_kind: 'text', p_body: b, p_reply: r?.id ?? null }));
  };
  const image = (f?: File) => f && void push({ kind: 'image', preview: URL.createObjectURL(f) }, async () => { const { blob, w, h } = await compress(f, 1400, 600_000); const path = await upload('chat', id, blob); return rpc<Message>('message_send', { p_conv: id, p_kind: 'image', p_media: { path, w, h } }); });
  const voice = (b: Blob, secs: number) => void push({ kind: 'voice', media: { path: '', secs } }, async () => { const path = await upload('chat', id, b); return rpc<Message>('message_send', { p_conv: id, p_kind: 'voice', p_media: { path, secs } }); });
  const again = (m: Message) => { setMs((a) => a && a.filter((x) => x.key !== m.key)); if (m.kind === 'text') void push({ body: m.body }, () => rpc<Message>('message_send', { p_conv: id, p_kind: 'text', p_body: m.body })); };
  const act = (a: string) => run(async () => { await rpc('conv_action', { p_id: id, p_action: a }); await Promise.all([reload(), qc.invalidateQueries({ queryKey: ['convs'] }), qc.invalidateQueries({ queryKey: ['badges'] })]); });
  const react = (m: Message, e: string) => { setSel(null); const mine = m.reactions.find((x) => x.user === me.id)?.emoji; void run(() => rpc('message_react', { p_id: m.id, p_emoji: mine === e ? null : e })); };

  if (!c) return <div className="w-full"><Head title={t('محادثة', 'Conversation')} />{cq.isError ? <Failed error={errorText(cq.error)} retry={() => cq.refetch()} /> : <div className="flex justify-center py-16 text-brand-ink"><Spinner /></div>}</div>;
  const who = Object.values(typing); const name = convName(c); const mineLast = ms?.filter((m) => m.sender?.id === me.id && !m.pending && !m.deleted).at(-1)?.id;
  const sub = who.length ? <span className="text-brand-ink">{c.kind === 'dm' ? t('يكتب الآن', 'écrit…') : t(`${who[0].name} يكتب`, `${who[0].name} écrit…`)}</span> : c.kind !== 'dm' ? count(c.members, 'مشارك واحد', 'مشاركان', 'مشاركين', 'مشاركًا', 'participant', 'participants') : c.peer?.last_seen ? (isOnline(c.peer.last_seen) ? t('متصل الآن', 'En ligne') : t(`آخر ظهور ${ago(c.peer.last_seen)}`, `Vu ${ago(c.peer.last_seen)}`)) : undefined;
  return (
    <div className="native-chat flex h-dvh w-full flex-col">
      <Head title={<Link to={c.peer ? `/u/${c.peer.username}` : c.group_slug ? `/g/${c.group_slug}` : '#'} onClick={(e) => { if (c.kind === 'group') { e.preventDefault(); setInfo(true); } }} className="flex items-center gap-2.5"><ConvAvatar c={c} size={36} /><span className="min-w-0"><bdi className="block truncate text-[15px] leading-5">{name}</bdi><span className="block truncate text-xs font-normal leading-4 text-muted">{sub}</span></span></Link>}><IconBtn label={t('بحث في المحادثة', 'Rechercher')} onClick={() => setFind(true)}><Search size={20} /></IconBtn><IconBtn label={t('خيارات المحادثة', 'Options')} onClick={() => setMenu(true)}><MoreHorizontal size={21} /></IconBtn></Head>
      <div ref={box} onScroll={(e) => { const b = e.currentTarget; const far = b.scrollHeight - b.scrollTop - b.clientHeight > 160; stick.current = !far; if (far !== away) setAway(far); if (b.scrollTop < 300) void older(); }} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3" role="log">
        <div>{err && !ms ? <Failed error={err} retry={first} /> : !ms ? <div className="flex justify-center py-10 text-brand-ink"><Spinner /></div> : <>
          {more ? <div className="flex h-10 items-center justify-center text-muted"><Spinner size={16} /></div> : <div className="flex flex-col items-center px-6 pb-6 pt-8 text-center"><ConvAvatar c={c} size={72} /><p className="mt-2 font-semibold">{name}</p><p className="max-w-72 text-[13px] leading-5 text-muted">{t('الرسائل محفوظة على خوادم المنصة ولا يراها إلا المشاركون، وليست مشفّرة من طرف إلى طرف.', 'Messages visibles des seuls participants, conservés sur nos serveurs, sans chiffrement de bout en bout.')}</p></div>}
          {ms.map((m, i) => { const p = ms[i - 1]; const day = !p || new Date(p.created_at).toDateString() !== new Date(m.created_at).toDateString(); const head = day || p.sender?.id !== m.sender?.id || +new Date(m.created_at) - +new Date(p.created_at) > 300_000;
            return <div key={m.key ?? m.id}>{day && <p className="my-3 text-center text-xs text-muted">{new Date(m.created_at).toDateString() === new Date().toDateString() ? t('اليوم', 'Aujourd’hui') : date(m.created_at)}</p>}<Bubble m={m} mine={m.sender?.id === me.id} head={head} group={c.kind !== 'dm'} onOpen={setSel} onRetry={again} status={m.sender?.id === me.id && m.id === mineLast && c.peer ? (c.peer.read_id >= m.id ? 'read' : c.peer.delivered_id >= m.id ? 'got' : 'sent') : null} me={me.id} /></div>; })}
          {c.kind === 'dm' && !c.peer?.accepted && c.peer && c.state === 'active' && !!ms.length && <p className="mx-auto my-3 max-w-72 text-center text-[13px] text-muted">{t(`يمكنك إرسال ثلاث رسائل حتى يقبل ${c.peer.name} طلبك.`, `Trois messages possibles tant que ${c.peer.name} n’a pas accepté.`)}</p>}</>}</div>
      </div>
      {away && <IconBtn label={t('إلى آخر رسالة', 'Dernier message')} onClick={() => box.current?.scrollTo({ top: box.current.scrollHeight, behavior: 'smooth' })} className="absolute! bottom-24 end-4 z-10 border border-line bg-raised"><ChevronDown size={20} /></IconBtn>}

      {c.state === 'request' ? <div className="border-t border-line px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] text-center"><p className="mb-3 text-sm">{t(`${c.peer?.name ?? name} يريد مراسلتك. لن يعرف أنك قرأت حتى تقبل.`, `${c.peer?.name ?? name} souhaite vous écrire. Rien ne lui indique que vous avez lu avant d’accepter.`)}</p><div className="flex gap-2"><Button className="flex-1" onClick={() => act('accept')}>{t('قبول', 'Accepter')}</Button><Button v="line" className="flex-1" onClick={async () => { if (await act('decline')) nav('/messages'); }}>{t('رفض', 'Refuser')}</Button>{c.peer && <Button v="danger" className="flex-1" onClick={() => setAsk('block')}>{t('حظر', 'Bloquer')}</Button>}</div></div>
        : c.peer?.blocked ? <div className="border-t border-line p-3 pb-[max(12px,env(safe-area-inset-bottom))]"><Button v="line" className="w-full" onClick={() => run(async () => { await rpc('block', { p_user: c.peer!.id, p_on: false }); await reload(); })}>{t('حظرت هذا الحساب. إلغاء الحظر', 'Compte bloqué. Débloquer')}</Button></div>
        : c.kind === 'dm' && !c.peer ? <p className="border-t border-line p-4 text-center text-sm text-muted">{t('هذا الحساب لم يعد موجودًا.', 'Ce compte n’existe plus.')}</p> : (
        <div className="border-t border-line pb-safe">
          {(reply || edit) && <div className="flex items-center gap-3 px-4 pt-2"><span className="h-9 w-1 rounded-full bg-brand" /><div className="min-w-0 flex-1 text-[13px] leading-5"><p className="font-semibold text-brand-ink">{edit ? t('تعديل الرسالة', 'Modifier') : (reply!.sender?.id === me.id ? t('الرد على نفسك', 'Vous') : reply!.sender?.name)}</p><p className="truncate text-muted">{snippet(edit ?? reply!)}</p></div><IconBtn label={t('إلغاء', 'Annuler')} onClick={() => { setReply(null); if (edit) setText(''); setEdit(null); }}><X size={18} /></IconBtn></div>}
          <div className="flex items-end gap-1 px-2 py-2">
            {!recs && <><input ref={file} type="file" accept="image/*" hidden onChange={(e) => { image(e.target.files?.[0]); e.target.value = ''; }} />{!edit && <IconBtn label={t('إرسال صورة', 'Envoyer une photo')} onClick={() => file.current?.click()} className="text-brand-ink"><ImagePlus size={22} /></IconBtn>}
              <textarea ref={ta} dir="auto" rows={1} value={text} maxLength={2000} onChange={(e) => { setText(e.target.value); pulse(); }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} placeholder={t('اكتب رسالة', 'Écrire un message')} aria-label={t('اكتب رسالة', 'Écrire un message')} className="max-h-32 min-h-10 flex-1 resize-none rounded-[20px] bg-surface px-4 py-2" /></>}
            {text.trim() && !recs ? <IconBtn label={edit ? t('حفظ', 'Enregistrer') : t('إرسال', 'Envoyer')} onClick={send} className="bg-brand text-on-brand hover:bg-brand">{edit ? <Check size={19} /> : <SendHorizontal size={18} className="flip" />}</IconBtn> : !edit && <Recorder active={recs} setActive={setRec} onSend={voice} />}
          </div>
        </div>)}

      <Sheet open={!!sel} onClose={() => setSel(null)} title={t('الرسالة', 'Message')}>{sel && <><div className="mb-3 flex justify-between">{EMO.map((e) => <button key={e} type="button" aria-label={t(`تفاعل ${e}`, `Réagir ${e}`)} onClick={() => react(sel, e)} className={`tap flex size-12 items-center justify-center rounded-full text-2xl ${sel.reactions.some((x) => x.user === me.id && x.emoji === e) ? 'bg-soft' : 'hover:bg-surface'}`}>{e}</button>)}</div>
        {[{ i: <Reply size={20} className="flip" />, l: t('رد', 'Répondre'), f: () => { setEdit(null); setReply(sel); ta.current?.focus(); } }, sel.kind === 'text' && { i: <Copy size={20} />, l: t('نسخ النص', 'Copier'), f: () => void copy(sel.body, t('نُسخ', 'Copié')) }, sel.sender?.id === me.id && sel.kind === 'text' && Date.now() - +new Date(sel.created_at) < 864e5 && { i: <Pencil size={20} />, l: t('تعديل', 'Modifier'), f: () => { setReply(null); setEdit(sel); setText(sel.body); ta.current?.focus(); } }, sel.sender?.id !== me.id && { i: <Flag size={20} />, l: t('إبلاغ عن الرسالة', 'Signaler'), f: () => useStore.setState({ report: { type: 'message', id: String(sel.id) } }) }, sel.sender?.id === me.id && { i: <Trash2 size={20} />, l: t('حذف للجميع', 'Supprimer pour tous'), d: true, f: () => void run(() => rpc('message_delete', { p_id: sel.id })) }].filter((x) => !!x).map((x) => <button key={x.l} type="button" onClick={() => { setSel(null); setTimeout(x.f, 60); }} className={`tap flex h-12 w-full items-center gap-3.5 rounded-xl text-start ${'d' in x ? 'text-danger' : ''}`}>{x.i}{x.l}</button>)}</>}</Sheet>
      <MenuSheet open={menu} onClose={() => setMenu(false)} title={name} items={[
        c.kind === 'group' && { icon: <Users size={20} />, label: t('المشاركون', 'Participants'), run: () => setInfo(true) },
        { icon: <Pin size={20} />, label: c.pinned ? t('إلغاء التثبيت', 'Désépingler') : t('تثبيت المحادثة', 'Épingler'), run: () => void act(c.pinned ? 'unpin' : 'pin') }, { icon: <BellOff size={20} />, label: c.muted ? t('إلغاء الكتم', 'Réactiver les notifications') : t('كتم الإشعارات', 'Mettre en sourdine'), run: () => void act(c.muted ? 'unmute' : 'mute') }, { icon: <Archive size={20} />, label: c.archived ? t('إخراج من الأرشيف', 'Désarchiver') : t('أرشفة', 'Archiver'), run: () => void act(c.archived ? 'unarchive' : 'archive') },
        { icon: <Eraser size={20} />, label: t('مسح المحادثة لديّ', 'Effacer de mon côté'), run: () => setAsk('clear') },
        c.peer && { icon: <Flag size={20} />, label: t('إبلاغ عن الحساب', 'Signaler le compte'), run: () => useStore.setState({ report: { type: 'user', id: c.peer!.id } }) }, c.peer && !c.peer.blocked && { icon: <Ban size={20} />, label: t('حظر', 'Bloquer'), danger: true, run: () => setAsk('block') }, c.kind !== 'dm' && { icon: <LogOut size={20} className="flip" />, label: t('مغادرة المحادثة', 'Quitter'), danger: true, run: () => setAsk('leave') }]} />
      <Confirm open={ask === 'clear'} onClose={() => setAsk(null)} title={t('مسح المحادثة؟', 'Effacer la conversation ?')} text={t('تختفي الرسائل من عندك فقط، وتبقى لدى الطرف الآخر.', 'Les messages disparaissent chez vous seulement.')} action={t('مسح', 'Effacer')} onYes={async () => { if (await act('clear')) { setMs([]); setMore(false); } }} />
      <Confirm open={ask === 'leave'} onClose={() => setAsk(null)} title={t('مغادرة المحادثة؟', 'Quitter la conversation ?')} text={t('لن تصلك رسائلها بعد الآن.', 'Vous n’en recevrez plus les messages.')} action={t('مغادرة', 'Quitter')} onYes={() => run(async () => { await rpc('conv_action', { p_id: id, p_action: 'leave' }); await qc.invalidateQueries({ queryKey: ['convs'] }); nav('/messages'); })} />
      <Confirm open={ask === 'block'} onClose={() => setAsk(null)} title={t(`حظر ${name}؟`, `Bloquer ${name} ?`)} text={t('لن يستطيع مراسلتك ولا رؤية ملفك ومنشوراتك الموقّعة باسمك.', 'Il ne pourra plus vous écrire ni voir votre profil et vos publications signées.')} action={t('حظر', 'Bloquer')} onYes={() => run(async () => { await rpc('block', { p_user: c.peer!.id, p_on: true }); await reload(); if (c.state === 'request') { await rpc('conv_action', { p_id: id, p_action: 'decline' }); await qc.invalidateQueries({ queryKey: ['convs'] }); nav('/messages'); } })} />
      <Sheet open={info} onClose={() => setInfo(false)} title={t('المشاركون', 'Participants')}><div className="-mx-4">{c.role === 'owner' && c.kind === 'group' && <button type="button" onClick={() => { setInfo(false); setAdd(true); }} className="flex h-12 w-full items-center gap-3 px-4 font-medium text-brand-ink"><UserPlus size={20} />{t('إضافة شخص', 'Ajouter quelqu’un')}</button>}{c.people?.map((u) => <Person key={u.id} u={u} sub={u.role === 'owner' ? t('المالك', 'Propriétaire') : undefined}>{c.role === 'owner' && u.id !== me.id && c.kind === 'group' && <Button size="sm" v="line" onClick={() => run(async () => { await rpc('conv_remove', { p_id: id, p_user: u.id }); await reload(); })}>{t('إزالة', 'Retirer')}</Button>}</Person>)}</div></Sheet>
      <PeoplePick open={add} onClose={() => setAdd(false)} title={t('إضافة إلى المحادثة', 'Ajouter')} action={t('إضافة', 'Ajouter')} onDone={(us) => run(async () => { for (const u of us) await rpc('conv_add', { p_id: id, p_user: u.id }); setAdd(false); await reload(); })} />
      <Find open={find} onClose={() => setFind(false)} id={id} onPick={(m) => { setFind(false); setSp({ m: String(m) }, { replace: true }); }} />
    </div>
  );
}
const snippet = (m: { kind: string; body: string }) => (m.kind === 'voice' ? tr('رسالة صوتية', 'Message vocal') : m.kind === 'image' ? m.body || tr('صورة', 'Photo') : m.body || tr('رسالة محذوفة', 'Message supprimé'));
function Find({ open, onClose, id, onPick }: { open: boolean; onClose: () => void; id: string; onPick: (m: number) => void }) {
  const { t } = useT(); const [x, setX] = useState(''); const q = useDebounced(x.trim()); const r = useQuery({ queryKey: ['msgsearch', q, id], queryFn: () => rpc<Message[]>('messages_search', { p_q: q, p_conv: id }), enabled: open && q.length > 1 });
  return <Sheet open={open} onClose={onClose} title={t('بحث في المحادثة', 'Rechercher')}><input type="search" value={x} onChange={(e) => setX(e.target.value)} aria-label={t('كلمة البحث', 'Mot à chercher')} placeholder={t('كلمة من الرسالة', 'Un mot du message')} className="h-11 w-full rounded-full bg-surface px-4" /><div className="mt-2 min-h-52">{r.data?.map((m) => <button key={m.id} type="button" onClick={() => onPick(m.id)} className="block w-full border-b border-line py-2.5 text-start"><span className="flex justify-between text-[13px] text-muted"><span>{m.sender?.name}</span><span>{date(m.created_at)}</span></span><span className="line-clamp-2">{m.body}</span></button>)}{r.data && !r.data.length && <Empty title={t('لا رسائل مطابقة', 'Aucun message trouvé')} />}</div></Sheet>;
}
function ChatImage({ m }: { m: Message }) {
  const { t } = useT(); const [src, setSrc] = useState(m.preview ?? ''); const [open, setOpen] = useState<number | null>(null); useEffect(() => { let on = true; if (m.media?.path) chatFile(m.media.path).then((u) => on && setSrc(u), () => undefined); return () => { on = false; }; }, [m.media?.path]);
  return <><button type="button" aria-label={t('فتح الصورة', 'Ouvrir l’image')} onClick={(e) => { e.stopPropagation(); if (src) setOpen(0); }} className="block w-56 max-w-full overflow-hidden rounded-xl bg-black/10" style={{ aspectRatio: Math.max(0.6, Math.min(1.8, (m.media?.w ?? 1) / (m.media?.h ?? 1))) }}>{src && <img src={src} alt="" className="size-full object-cover" />}</button>{open !== null && <Viewer src={[src]} at={0} setAt={setOpen} />}</>;
}
const Bubble = memo(function Bubble({ m, mine, head, group, onOpen, onRetry, status, me }: { m: Message; mine: boolean; head: boolean; group: boolean; me: string; onOpen: (m: Message) => void; onRetry: (m: Message) => void; status: 'sent' | 'got' | 'read' | null }) {
  const { t } = useT(); const hold = useRef<ReturnType<typeof setTimeout>>(undefined); const live = !m.deleted && !m.pending; const open = () => live && onOpen(m); const rx = [...new Set(m.reactions.map((r) => r.emoji))];
  return (
    <div id={`m${m.id}`} className={`group flex items-end gap-2 rounded-lg ${head ? 'mt-3' : 'mt-0.5'} ${mine ? 'justify-end' : ''}`}>
      {group && !mine && <span className="w-7 shrink-0 self-start">{head && <Avatar u={m.sender} size={28} />}</span>}
      {mine && live && <button type="button" aria-label={t('خيارات الرسالة', 'Options')} onClick={open} className="hidden self-center rounded-full p-1.5 text-muted opacity-0 focus:opacity-100 group-hover:opacity-100 md:block"><MoreHorizontal size={17} /></button>}
      <div className={`flex max-w-[78%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
        {group && !mine && head && <span className="mb-0.5 text-[13px] font-medium text-muted">{m.sender?.name ?? t('حساب محذوف', 'Compte supprimé')}</span>}
        <div onContextMenu={(e) => { if (live && matchMedia('(pointer: coarse)').matches) { e.preventDefault(); } }} onTouchStart={() => { hold.current = setTimeout(open, 420); }} onTouchEnd={() => clearTimeout(hold.current)} onTouchMove={() => clearTimeout(hold.current)} onDoubleClick={open}
          className={`native-bubble max-w-full rounded-[18px] ${m.kind === 'image' && !m.deleted ? 'p-1' : 'px-3.5 py-2'} ${m.deleted ? 'border border-line text-muted' : mine ? 'rounded-ee-md bg-brand text-on-brand [&_a]:text-inherit [&_a]:underline' : 'rounded-es-md bg-card'} ${m.pending === 'failed' ? 'opacity-60' : ''}`}>
          {m.reply && !m.deleted && <div className={`mb-1 rounded-lg border-s-[3px] px-2.5 py-1 text-[13px] leading-5 ${mine ? 'border-white/70 bg-white/15' : 'border-brand bg-bg'}`}><p className="font-semibold">{m.reply.name}</p><p dir="auto" className="line-clamp-2 opacity-85">{snippet(m.reply)}</p></div>}
          {m.deleted ? <span className="text-sm">{t('رسالة محذوفة', 'Message supprimé')}</span> : m.kind === 'voice' ? <VoiceNote path={m.media?.path ?? ''} secs={m.media?.secs ?? 1} mine={mine} seed={m.id % 97} /> : m.kind === 'image' ? <ChatImage m={m} /> : <Rich text={m.body} clamp={900} />}
        </div>
        {rx.length > 0 && <button type="button" onClick={open} className={`-mt-1.5 flex items-center gap-0.5 rounded-full border-2 border-bg px-1.5 text-[13px] leading-5 ${m.reactions.some((r) => r.user === me) ? 'bg-soft' : 'bg-surface'}`}>{rx.map((e) => <span key={e}>{e}</span>)}{m.reactions.length > 1 && <span className="ms-0.5 text-xs text-muted">{m.reactions.length}</span>}</button>}
        {(head || status || m.pending || m.edited) && <span className="mt-0.5 flex items-center gap-1 px-1 text-[11px] leading-4 text-muted">{m.pending === 'failed' ? <button type="button" onClick={() => onRetry(m)} className="flex items-center gap-1 text-danger"><CircleAlert size={13} />{m.kind === 'text' ? t('لم تُرسل. أعد المحاولة', 'Non envoyé. Réessayer') : t('لم تُرسل. اضغط للحذف', 'Non envoyé. Retirer')}</button> : <>{clock(m.created_at)}{m.edited && !m.deleted && t('، معدّلة', ', modifié')}{m.pending ? <Clock size={12} /> : status === 'read' ? <CheckCheck size={15} className="text-brand-ink" aria-label={t('قُرئت', 'Lu')} /> : status === 'got' ? <CheckCheck size={15} aria-label={t('وصلت', 'Reçu')} /> : status === 'sent' && <Check size={14} aria-label={t('أُرسلت', 'Envoyé')} />}</>}</span>}
      </div>
      {!mine && live && <button type="button" aria-label={t('خيارات الرسالة', 'Options')} onClick={open} className="hidden self-center rounded-full p-1.5 text-muted opacity-0 focus:opacity-100 group-hover:opacity-100 md:block"><MoreHorizontal size={17} /></button>}
    </div>
  );
});
