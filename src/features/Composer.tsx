import { useQuery } from '@tanstack/react-query';
import { BarChart3, ChevronDown, Clock, Eye, ImagePlus, MessageCircle, Plus, Users, VenetianMask, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { rpc, upload } from '@/lib/api';
import { patchPost, qc } from '@/lib/hooks';
import { compress } from '@/lib/images';
import { errorText, useT } from '@/lib/i18n';
import { nav } from '@/lib/nav';
import { toast, useStore, type ComposerSeed } from '@/lib/store';
import type { Group, GroupRef, Img, Mini, Post, PostKind } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { GroupIcon } from '@/ui/icons';
import { Button, Choice, IconBtn, Sheet, Spinner } from '@/ui/kit';
import { Name } from '@/ui/Name';
import { Rich } from './Rich';

interface Pic { key: string; url: string; p: number; img?: Img; failed?: boolean; file: File }
const MAX = 1500;
export function Composer() {
  const seed = useStore((s) => s.composer);
  return seed ? <Editor key={JSON.stringify([seed.kind, seed.edit?.id, seed.ask?.id])} seed={seed} /> : null;
}
function Editor({ seed }: { seed: ComposerSeed }) {
  const { t, ar } = useT(); const me = useStore((s) => s.me)!; const edit = seed.edit; const close = () => { if (!submitting.current) useStore.setState({ composer: null }); };
  const dkey = edit || seed.ask ? null : `mj_draft_${me.id}_${seed.kind ?? 'post'}${seed.group ? '_g'+seed.group.id : ''}`;
  const draft = useMemo(() => { try { return dkey ? (JSON.parse(localStorage.getItem(dkey) ?? 'null') as { body: string; poll: string[] | null; anon?: boolean; kind?: PostKind; hours?: number; policy?: 'everyone' | 'followers' | 'none'; group?: GroupRef | null } | null) : null; } catch { return null; } }, [dkey]);
  const [body, setBody] = useState(edit?.body ?? draft?.body ?? ''); const [poll, setPoll] = useState<string[] | null>(draft?.poll ?? null); const [hours, setHours] = useState(draft?.hours ?? 24);
  const [kind, setKind] = useState<PostKind>(draft?.kind ?? seed.kind ?? 'post'); const [anon, setAnon] = useState(seed.kind === 'confession' || (seed.anon ?? draft?.anon ?? !!draft)); const [group, setGroup] = useState<GroupRef | null>(seed.group ?? draft?.group ?? null);
  const [policy, setPolicy] = useState<'everyone' | 'followers' | 'none'>(draft?.policy ?? 'everyone'); const [pics, setPics] = useState<Pic[]>([]); const [sub, setSub] = useState<'group' | 'policy' | 'who' | 'preview' | null>(null);
  const submitting = useRef(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const urls = useRef(new Set<string>()); const ta = useRef<HTMLTextAreaElement>(null); const input = useRef<HTMLInputElement>(null);
  const fixedAnon = kind === 'confession', noAnon = kind === 'ask';
  useEffect(() => () => { urls.current.forEach(URL.revokeObjectURL); urls.current.clear(); }, []);
  useEffect(() => { if (!dkey) return; try { if (body.trim() || poll) localStorage.setItem(dkey, JSON.stringify({ body, poll, anon, kind, hours, policy, group })); else localStorage.removeItem(dkey); } catch { /* full */ } }, [body, poll, anon, kind, hours, policy, group, dkey]);

  // @mention suggestions for the word at the caret
  const [word, setWord] = useState(''); const { data: people } = useQuery({ queryKey: ['mention', word], queryFn: () => rpc<Mini[]>('search_people', { p_q: word }), enabled: word.length > 1 });
  const track = () => { const x = ta.current; if (!x) return; setWord(/@([A-Za-z0-9_]{2,20})$/.exec(x.value.slice(0, x.selectionStart))?.[1] ?? ''); };
  const mention = (u: Mini) => { const x = ta.current!, at = x.selectionStart; setBody(body.slice(0, at).replace(/@[A-Za-z0-9_]*$/, `@${u.username} `) + body.slice(at)); setWord(''); x.focus(); };

  const send = (pic: Pic) => compress(pic.file).then(async ({ blob, w, h }) => {
    const path = await upload('media', 'p', blob, (p) => setPics((a) => a.map((x) => (x.key === pic.key ? { ...x, p } : x))));
    setPics((a) => a.map((x) => (x.key === pic.key ? { ...x, p: 1, img: { path, w, h } } : x)));
  }).catch((e) => { setPics((a) => a.map((x) => (x.key === pic.key ? { ...x, failed: true } : x))); setErr(errorText(e)); });
  const add = (fs: FileList | null) => { const n = [...(fs ?? [])].filter((f) => f.type.startsWith('image/')).slice(0, 4 - pics.length).map((file) => ({ key: crypto.randomUUID(), url: URL.createObjectURL(file), p: 0, file })); n.forEach(x => urls.current.add(x.url)); setPics((a) => [...a, ...n]); n.forEach(send); };
  const opts = poll?.map((x) => x.trim()).filter(Boolean); const uploading = pics.some((x) => !x.img);
  const ready = !busy && !uploading && body.length <= MAX && (body.trim() || pics.length || edit?.images.length) && (!poll || (opts!.length >= 2 && !!body.trim()));

  const submit = async () => {
    if (!ready || submitting.current) return; submitting.current = true; setBusy(true); setErr('');
    try {
      if (edit) { const p = await rpc<Post>('edit_post', { p_id: edit.id, p_body: body }); patchPost(p.id, (o) => ({ ...p, reposted_by: o.reposted_by })); toast(t('حُفظ التعديل', 'Modification enregistrée')); return useStore.setState({ composer: null }); }
      const p = await rpc<Post>('create_post', { p: { kind, body, anon, group_id: group?.id, ask_id: seed.ask?.id, comment_policy: policy, images: pics.map((x) => x.img), poll: poll ? { options: opts, hours } : undefined } });
      if (dkey) { try { localStorage.removeItem(dkey); } catch { /* already published */ } }
      useStore.setState({ composer: null }); void qc.invalidateQueries({ queryKey: ['feed'] }); if (kind === 'question') void qc.invalidateQueries({ queryKey: ['question'] }); if (seed.ask) { void qc.invalidateQueries({ queryKey: ['asks'] }); void qc.invalidateQueries({ queryKey: ['badges'] }); }
      toast(t('نُشر', 'Publié'), 'info', { label: t('عرض', 'Voir'), run: () => void nav.go(`/post/${p.id}`) });
    } catch (e) { setErr(errorText(e)); } finally { submitting.current = false; setBusy(false); }
  };
  const title = edit ? t('تعديل المنشور', 'Modifier') : { post: t('منشور جديد', 'Nouvelle publication'), confession: t('فضفضة', 'Confidence'), story: t('منشور ليوم واحد', 'Publication de 24 h'), question: t('سؤال اليوم', 'Question du jour'), ask: t('الإجابة عن سؤال', 'Répondre à la question') }[kind];
  const prompt = seed.ask?.body ?? (seed.question && (ar ? seed.question.ar : seed.question.fr)); const tool = 'size-11! text-brand-ink';
  return (
    <Sheet open onClose={close} title={title} wide full footer={
      <div className="flex items-center gap-1">
        {!edit && <div className="no-bar flex min-w-0 flex-1 items-center overflow-x-auto"><IconBtn label={t('إضافة صور', 'Ajouter des images')} disabled={pics.length >= 4} onClick={() => input.current?.click()} className={`-ms-2 ${tool}`}><ImagePlus size={21} /></IconBtn>
          <IconBtn label={t('إضافة استطلاع', 'Ajouter un sondage')} aria-pressed={!!poll} onClick={() => setPoll(poll ? null : ['', ''])} className={tool}><BarChart3 size={21} /></IconBtn>
          {(kind === 'post' || kind === 'story') && <IconBtn label={t('يختفي بعد 24 ساعة', 'Disparaît après 24 h')} aria-pressed={kind === 'story'} onClick={() => setKind(kind === 'story' ? 'post' : 'story')} className={`${tool} ${kind === 'story' ? 'bg-brand! text-on-brand!' : ''}`}><Clock size={21} /></IconBtn>}
          <IconBtn label={t('من يمكنه التعليق', 'Qui peut commenter')} onClick={() => setSub('policy')} className={tool}><MessageCircle size={21} /></IconBtn>
          <IconBtn label={t('معاينة', 'Aperçu')} disabled={!body.trim() && !pics.length} onClick={() => setSub('preview')} className={tool}><Eye size={21} /></IconBtn></div>}
        {edit && <span className="flex-1" />}{body.length > MAX - 200 && <span className={`me-3 text-[13px] tabular-nums ${body.length > MAX ? 'text-danger' : 'text-muted'}`}>{MAX - body.length}</span>}
        <Button busy={busy} disabled={!ready} onClick={submit}>{edit ? t('حفظ', 'Enregistrer') : t('نشر', 'Publier')}</Button>
      </div>}>
      <div className="native-author flex items-center gap-3">
        <Avatar u={anon ? null : me} size={42} />
        <div className="flex min-w-0 flex-wrap gap-1.5">
          {!edit && <><button type="button" disabled={fixedAnon || noAnon} onClick={() => setSub('who')} className={`tap inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium ${anon ? 'bg-brand text-on-brand' : 'bg-soft text-brand-ink'}`}>{anon && <VenetianMask size={15} />}{anon ? t('مجهول', 'Anonyme') : me.name}{!fixedAnon && !noAnon && <ChevronDown size={14} />}</button>
            {kind !== 'ask' && <button type="button" onClick={() => setSub('group')} className="tap inline-flex min-h-11 max-w-44 items-center gap-1.5 rounded-full border border-line px-3 text-[13px] font-medium"><Users size={14} /><span className="truncate">{group ? (ar ? group.name : (group.name_fr ?? group.name)) : t('للجميع', 'Tout le monde')}</span><ChevronDown size={14} /></button>}</>}
        </div>
      </div>
      {!edit && <p className="mt-3 text-sm text-muted">{anon ? t('سيظهر منشورك باسم مجهول دون صورة حسابك أو اسمه.', 'Votre publication sera anonyme, sans votre nom ni avatar.') : t('سيظهر منشورك باسم حسابك وصورته.', 'Votre publication affichera votre pseudo et votre avatar.')}</p>}
      {kind === 'story' && <p className="mt-2 text-[13px] text-muted">{t('يختفي هذا المنشور من العرض بعد 24 ساعة.', 'Cette publication disparaît après 24 heures.')}</p>}
      {prompt && <p dir="auto" className="mt-3 rounded-xl bg-soft px-3.5 py-2.5 text-sm font-medium text-brand-ink">{prompt}</p>}
      <textarea ref={ta} dir="auto" value={body} onChange={(e) => { setBody(e.target.value); track(); }} onPaste={(e) => { if (e.clipboardData.files.length && !edit) { e.preventDefault(); add(e.clipboardData.files); } }} aria-label={t('نص المنشور', 'Texte')} className="native-editor mt-2 min-h-44 w-full resize-y rounded-xl bg-transparent py-3 text-[17px] leading-7" rows={6} maxLength={MAX}
        placeholder={{ post: t('بمَ تفكر؟', 'À quoi pensez-vous ?'), confession: t('قل ما يثقل عليك. لن يظهر اسمك.', 'Dites ce qui vous pèse. Votre nom n’apparaîtra pas.'), story: t('شيء ليومٍ واحد فقط', 'Quelque chose pour un jour seulement'), question: t('اكتب إجابتك', 'Votre réponse'), ask: t('اكتب إجابتك', 'Votre réponse') }[kind]} />
      {!!people?.length && word && <div className="mb-3 overflow-hidden rounded-xl border border-line">{people.slice(0, 4).map((u) => <button key={u.id} type="button" onClick={() => mention(u)} className="flex w-full items-center gap-2.5 px-3 py-2 text-start hover:bg-surface"><Avatar u={u} size={30} /><Name u={u} className="text-sm" /><bdi className="text-[13px] text-muted">@{u.username}</bdi></button>)}</div>}
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
      {!!pics.length && <div className="mt-2 grid grid-cols-4 gap-2">{pics.map((x) => <div key={x.key} className="relative aspect-square overflow-hidden rounded-xl bg-surface"><img src={x.url} alt="" className="size-full object-cover" />
        {!x.img && <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-xs font-semibold text-white">{x.failed ? <button type="button" onClick={() => { setErr(''); setPics((a) => a.map((y) => (y.key === x.key ? { ...y, failed: false, p: 0 } : y))); void send(x); }}>{t('إعادة', 'Réessayer')}</button> : x.p ? `${Math.round(x.p * 100)}%` : <Spinner />}</div>}
        <button type="button" aria-label={t('إزالة الصورة', 'Retirer')} onClick={() => { URL.revokeObjectURL(x.url); urls.current.delete(x.url); setPics((a) => a.filter((y) => y.key !== x.key)); }} className="absolute end-1 top-1 rounded-full bg-black/65 p-1 text-white"><X size={14} /></button></div>)}</div>}
      {poll && <div className="mt-3 space-y-2">{poll.map((o, i) => <div key={i} className="flex gap-1"><input dir="auto" value={o} maxLength={60} onChange={(e) => setPoll(poll.map((x, j) => (j === i ? e.target.value : x)))} placeholder={t(`الخيار ${i + 1}`, `Choix ${i + 1}`)} aria-label={t(`الخيار ${i + 1}`, `Choix ${i + 1}`)} className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3.5 focus:border-brand" />{poll.length > 2 && <IconBtn label={t('حذف الخيار', 'Retirer')} onClick={() => setPoll(poll.filter((_, j) => j !== i))}><X size={18} /></IconBtn>}</div>)}
        <div className="flex items-center justify-between">{poll.length < 5 ? <button type="button" onClick={() => setPoll([...poll, ''])} className="flex items-center gap-1.5 text-sm font-medium text-brand-ink"><Plus size={16} />{t('إضافة خيار', 'Ajouter un choix')}</button> : <span />}
          <label className="flex items-center gap-2 text-sm text-muted">{t('المدة', 'Durée')}<select value={hours} onChange={(e) => setHours(+e.target.value)} className="rounded-lg border border-line bg-bg px-2 py-1 text-ink"><option value={6}>{t('6 ساعات', '6 heures')}</option><option value={24}>{t('يوم', '1 jour')}</option><option value={72}>{t('3 أيام', '3 jours')}</option><option value={168}>{t('أسبوع', '1 semaine')}</option></select></label></div>{!body.trim() && <p className="text-[13px] text-muted">{t('اكتب سؤال الاستطلاع في الأعلى.', 'Écrivez la question au-dessus.')}</p>}</div>}
      {err && <p role="alert" className="mt-3 text-sm text-danger">{err}</p>}

      <Sheet open={sub === 'who'} onClose={() => setSub(null)} title={t('النشر باسم', 'Publier en tant que')}><Choice value={anon ? 'a' : 'n'} onChange={(k) => { setAnon(k === 'a'); setSub(null); }} options={[['n', me.name, `@${me.username}`], ['a', t('مجهول', 'Anonyme'), t('لا يظهر حسابك للآخرين في أي مكان. يبقى مسجلًا لدى الإدارة لمعالجة البلاغات الخطيرة.', 'Votre compte n’apparaît nulle part. L’administration peut l’identifier en cas de signalement grave.')]]} /></Sheet>
      <Sheet open={sub === 'policy'} onClose={() => setSub(null)} title={t('من يمكنه التعليق؟', 'Qui peut commenter ?')}><Choice value={policy} onChange={(k) => { setPolicy(k); setSub(null); }} options={[['everyone', t('الجميع', 'Tout le monde')], ...(anon ? [] : [['followers', t('متابعوك', 'Vos abonnés')] as ['followers', string]]), ['none', t('لا أحد', 'Personne')]]} /></Sheet>
      <GroupPick open={sub === 'group'} onClose={() => setSub(null)} onPick={(g) => { setGroup(g); setSub(null); }} />
      <Sheet open={sub === 'preview'} onClose={() => setSub(null)} title={t('معاينة', 'Aperçu')}><div className={`flex gap-3 py-1 ${anon ? 'veil ps-4' : ''}`}><Avatar u={anon ? null : me} /><div className="min-w-0 flex-1"><Name u={anon ? null : me} />{body && <Rich text={body} />}{!!pics.length && <div className={`mt-2 grid gap-0.5 overflow-hidden rounded-2xl ${pics.length > 1 ? 'grid-cols-2' : ''}`}>{pics.map((x) => <img key={x.key} src={x.url} alt="" className="aspect-[1.15] w-full object-cover" />)}</div>}{opts?.map((o) => <div key={o} className="mt-1.5 rounded-xl border border-brand/50 py-2 text-center text-sm font-medium text-brand-ink">{o}</div>)}</div></div></Sheet>
    </Sheet>
  );
}
function GroupPick({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (g: GroupRef | null) => void }) {
  const { t, ar } = useT(); const { data } = useQuery({ queryKey: ['groups', 'mine', '', ''], queryFn: () => rpc<Group[]>('groups_list', { p_mode: 'mine' }), enabled: open });
  const row = 'tap flex w-full items-center gap-3 py-2 text-start';
  return <Sheet open={open} onClose={onClose} title={t('أين تنشر؟', 'Où publier ?')}><button type="button" className={row} onClick={() => onPick(null)}><span className="flex size-10 items-center justify-center rounded-xl bg-soft text-brand-ink"><Users size={20} /></span>{t('للجميع', 'Tout le monde')}</button>{data?.map((g) => <button key={g.id} type="button" className={row} onClick={() => onPick(g)}><GroupIcon g={g} size={40} />{ar ? g.name : (g.name_fr ?? g.name)}</button>)}{data && !data.length && <p className="py-3 text-sm text-muted">{t('لم تنضم إلى أي مجموعة بعد.', 'Vous n’avez rejoint aucun groupe.')}</p>}</Sheet>;
}
