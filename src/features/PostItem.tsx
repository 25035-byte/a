import { motion } from 'framer-motion';
import { Ban, Bookmark, Clock, Copy, Flag, Heart, ImageDown, Link2, Lock, MessageCircle, MoreHorizontal, Pencil, Pin, Repeat2, Share, Trash2, X } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { mediaUrl, rpc } from '@/lib/api';
import { postCard, shareFile } from '@/lib/card';
import { copy, patchPost, qc, share, toggle, useAct } from '@/lib/hooks';
import { ago, count, errorText, full, num, useT } from '@/lib/i18n';
import { toast, useStore } from '@/lib/store';
import type { Img, Poll, Post } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { Confirm, IconBtn, MenuSheet } from '@/ui/kit';
import { Name } from '@/ui/Name';
import { Rich } from './Rich';

export function Images({ images }: { images: Img[] }) {
  const [at, setAt] = useState<number | null>(null); const { t } = useT(); const n = images.length;
  if (!n) return null;
  return (
    <>
      <div className={`mt-2.5 overflow-hidden rounded-xl border border-line ${n > 1 ? 'grid grid-cols-2 gap-0.5' : ''}`} onClick={(e) => e.stopPropagation()}>
        {images.map((m, i) => (
          <button key={m.path} type="button" aria-label={t(`فتح الصورة ${i + 1}`, `Ouvrir l’image ${i + 1}`)} onClick={() => setAt(i)} className={`block w-full bg-surface ${n === 3 && i === 0 ? 'row-span-2' : ''}`}
            style={n === 1 ? { aspectRatio: `${Math.max(0.75, Math.min(1.9, m.w / m.h))}` } : { aspectRatio: n === 3 && i === 0 ? undefined : '1.15' }}>
            <img src={mediaUrl(m.path)} alt="" width={m.w} height={m.h} loading="lazy" decoding="async" className="size-full object-cover" />
          </button>))}
      </div>
      {at !== null && <Viewer src={images.map((m) => mediaUrl(m.path))} at={at} setAt={setAt} />}
    </>
  );
}
export function Viewer({ src, at, setAt }: { src: string[]; at: number; setAt: (n: number | null) => void }) {
  const { t } = useT();
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setAt(null); if (e.key === 'ArrowRight') setAt((at + 1) % src.length); if (e.key === 'ArrowLeft') setAt((at - 1 + src.length) % src.length); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, [at, src.length, setAt]);
  return createPortal(<div role="dialog" aria-modal aria-label={t('عرض الصورة', 'Image')} className="fixed inset-0 z-[70] bg-black" onClick={(e) => e.stopPropagation()}>
    <div dir="ltr" className="no-bar flex h-full snap-x snap-mandatory overflow-x-auto" ref={(d) => { if (d && !d.dataset.i) { d.dataset.i = '1'; d.scrollLeft = at * d.clientWidth; } }}>{src.map((s) => <div key={s} className="flex h-full w-full shrink-0 snap-center items-center justify-center" onClick={() => setAt(null)}><img src={s} alt="" className="max-h-full max-w-full object-contain" /></div>)}</div>
    <IconBtn label={t('إغلاق', 'Fermer')} onClick={() => setAt(null)} className="absolute! end-3 top-[max(12px,env(safe-area-inset-top))] bg-black/50 text-white hover:bg-black/70"><X size={22} /></IconBtn>
  </div>, document.body);
}

export function PollView({ post }: { post: Post }) {
  const { t } = useT(); const [voting,setVoting]=useState(false); const voteLock=useRef(false); const p = post.poll!; const max = Math.max(1, ...(p.counts ?? []));
  const vote = async (i: number) => { if(voteLock.current) return; voteLock.current=true; setVoting(true); try { await qc.cancelQueries({queryKey:['feed']}); const poll = await rpc<Poll>('vote', { p_id: post.id, p_option: i }); patchPost(post.id, (x) => ({ ...x, poll })); } catch (e) { toast(errorText(e), 'error'); } finally { voteLock.current=false;setVoting(false); } };
  const left = Math.max(0, +new Date(p.ends_at) - Date.now()) / 3.6e6;
  return (
    <div className="mt-2.5 space-y-1.5" onClick={(e) => e.stopPropagation()}>
      {p.options.map((o, i) => {
        if (!p.counts) return <button key={i} type="button" disabled={voting} aria-busy={voting} onClick={() => vote(i)} className="tap flex min-h-11 w-full items-center justify-center rounded-lg border border-line px-4 py-1.5 text-sm font-medium text-ink hover:border-brand hover:bg-soft"><bdi>{o}</bdi></button>;
        const pc = p.total ? Math.round((p.counts[i] / p.total) * 100) : 0;
        return <div key={i} className="relative flex min-h-10 items-center justify-between gap-3 overflow-hidden rounded-lg bg-bg px-3.5 py-1.5 text-sm"><motion.div initial={{ width: 0 }} animate={{ width: `${pc}%` }} transition={{ duration: 0.45, ease: 'easeOut' }} className={`absolute inset-y-0 start-0 ${p.counts[i] === max && p.total ? 'bg-brand' : 'bg-line'}`} /><span className={`relative ${p.voted === i ? 'font-semibold' : ''}`}><bdi>{o}</bdi>{p.voted === i && <span className="ms-2 text-xs opacity-80">{t('صوتك', 'Votre vote')}</span>}</span><span className="relative font-medium tabular-nums">{pc}%</span></div>;
      })}
      <p className="text-[13px] text-muted">{count(p.total, 'صوت واحد', 'صوتان', 'أصوات', 'صوتًا', 'vote', 'votes')}{t('، ', ', ')}{p.closed ? t('انتهى التصويت', 'terminé') : left < 1 ? t('ينتهي خلال أقل من ساعة', 'moins d’une heure restante') : left < 24 ? t(`ينتهي بعد ${Math.ceil(left)} س`, `encore ${Math.ceil(left)} h`) : t(`ينتهي بعد ${Math.ceil(left / 24)} ي`, `encore ${Math.ceil(left / 24)} j`)}</p>
    </div>
  );
}

export function useShare(post: Post) {
  const { t } = useT(); const [open, setOpen] = useState(false); const priv = !!post.group?.private; const url = `${location.origin}/post/${post.id}`;
  const node = <MenuSheet open={open} onClose={() => setOpen(false)} title={t('مشاركة المنشور', 'Partager')} items={[
    { icon: <Copy size={20} />, label: t('نسخ الرابط', 'Copier le lien'), run: () => copy(url, t('نُسخ الرابط', 'Lien copié')) },
    !priv && { icon: <Share size={20} />, label: t('مشاركة الرابط', 'Partager le lien'), run: () => share(url, t('منشور على مجهول', 'Une publication sur Majhoul'), t('نُسخ الرابط', 'Lien copié')) },
    !priv && !post.expires_at && { icon: <ImageDown size={20} />, label: t('بطاقة صورة لحالة واتساب أو فيسبوك', 'Image pour statut WhatsApp ou Facebook'), run: () => void postCard(post).then(shareFile).catch((e) => toast(errorText(e), 'error')) },
  ]} />;
  return { node, open: () => setOpen(true) };
}

export const PostItem = memo(function PostItem({ post, detail, showGroup = true }: { post: Post; detail?: boolean; showGroup?: boolean }) {
  const { t, ar } = useT(); const nav = useNavigate(); const guest = useStore((s) => s.status !== 'in'); const [menu, setMenu] = useState(false); const [del, setDel] = useState(false); const { run } = useAct(); const sh = useShare(post);
  const need = (f: () => void) => (e: React.MouseEvent) => { e.stopPropagation(); if (guest) nav('/login'); else f(); };
  const open = () => { if (!detail && !getSelection()?.toString()) nav(`/post/${post.id}`); };
  const act = 'tap -mx-2 inline-flex h-9 min-w-9 items-center gap-1.5 rounded-full px-2 text-[13px] tabular-nums';
  const who = post.author ? `/u/${post.author.username}` : null;
  const av = <Avatar u={post.author} size={detail ? 44 : 40} />;
  return (
    <article onClick={open} className={`native-post card border-b border-line px-4 pb-2 pt-3.5 ${detail ? '' : 'cursor-pointer'} ${post.anon ? 'veil' : ''}`}>
      {post.reposted_by && <p className="mb-1.5 flex items-center gap-2 ps-6 text-[13px] text-muted"><Repeat2 size={15} /><span className="truncate">{t(`${post.reposted_by.name} أعاد النشر`, `${post.reposted_by.name} a republié`)}</span></p>}
      {post.pinned && <p className="mb-1.5 flex items-center gap-2 ps-6 text-[13px] text-muted"><Pin size={14} />{t('مثبّت', 'Épinglé')}</p>}
      <div className="flex gap-3">
        {who ? <Link to={who} onClick={(e) => e.stopPropagation()} aria-label={post.author!.name} className="h-fit rounded-full">{av}</Link> : av}
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                {who ? <Link to={who} onClick={(e) => e.stopPropagation()} className="min-w-0 hover:underline"><Name u={post.author} className="max-w-full" /></Link> : <Name u={null} />}
                {post.author && <bdi className="hidden min-w-0 shrink-[3] truncate text-[13px] text-muted min-[350px]:block">@{post.author.username}</bdi>}
                {!detail && <time dateTime={post.created_at} title={full(post.created_at)} className="shrink-0 text-[13px] text-muted">{ago(post.created_at)}</time>}
              </div>
              {(post.group && showGroup) || post.mine && post.anon || post.expires_at || post.kind === 'confession' ? <p className="flex flex-wrap items-center gap-x-2.5 text-[13px] leading-5 text-muted">
                {post.group && showGroup && <Link to={`/g/${post.group.slug}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-brand-ink hover:underline">{post.group.private && <Lock size={12} />}{ar ? post.group.name : (post.group.name_fr ?? post.group.name)}</Link>}
                {post.kind === 'confession' && <span>{t('فضفضة', 'Confidence')}</span>}
                {post.mine && post.anon && <span>{t('منشورك، ولا يظهر اسمك لغيرك', 'Vous seul voyez que c’est vous')}</span>}
                {post.expires_at && <span className="inline-flex items-center gap-1"><Clock size={12} />{t(`يختفي بعد ${Math.max(1, Math.ceil((+new Date(post.expires_at) - Date.now()) / 3.6e6))} س`, `disparaît dans ${Math.max(1, Math.ceil((+new Date(post.expires_at) - Date.now()) / 3.6e6))} h`)}</span>}
              </p> : null}
            </div>
            <IconBtn label={t('خيارات المنشور', 'Options')} onClick={(e) => { e.stopPropagation(); setMenu(true); }} className="-me-2.5 -mt-2 size-9! text-muted"><MoreHorizontal size={19} /></IconBtn>
          </div>
          {(post.ask_body || post.question) && <div dir="auto" className={`mt-1.5 rounded-lg px-3.5 py-2.5 text-sm font-medium ${post.question ? 'bg-surface text-ink' : 'bg-soft text-brand-ink'}`}>{post.ask_body ?? (ar ? post.question!.ar : post.question!.fr)}</div>}
          {post.body && <div className={`mt-1 ${detail ? 'text-[17px] leading-7' : ''}`}><Rich text={post.body} clamp={detail ? undefined : 420} /></div>}
          <Images images={post.images} />
          {post.poll && <PollView post={post} />}
          {detail && <p className="mt-3 text-[13px] text-muted">{full(post.created_at)}{post.edited_at && t('، عُدّل', ', modifié')}</p>}
          <div className="native-post-actions mt-2 flex items-center justify-between text-muted">
            <button type="button" aria-pressed={post.liked} aria-label={t('إعجاب', 'J’aime')} onClick={need(() => toggle(post, 'liked'))} className={`${act} ${post.liked ? 'text-henna' : ''}`}><motion.span key={String(post.liked)} initial={post.liked ? { scale: 0.7 } : false} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 16 }}><Heart size={19} fill={post.liked ? 'currentColor' : 'none'} /></motion.span>{post.likes > 0 && num(post.likes)}</button>
            <button type="button" aria-label={t('التعليقات', 'Commentaires')} onClick={(e) => { e.stopPropagation(); if (detail) document.getElementById('comment-box')?.focus(); else nav(`/post/${post.id}`); }} className={act}><MessageCircle size={19} className="flip" />{post.comments > 0 && num(post.comments)}</button>
            <button type="button" disabled={!!post.expires_at || !!post.group?.private} aria-pressed={post.reposted} aria-label={t('إعادة النشر', 'Republier')} onClick={need(() => toggle(post, 'reposted'))} className={`${act} disabled:opacity-35 ${post.reposted ? 'text-acacia' : ''}`}><Repeat2 size={20} />{post.reposts > 0 && num(post.reposts)}</button>
            <button type="button" aria-pressed={post.saved} aria-label={t('حفظ', 'Enregistrer')} onClick={need(() => toggle(post, 'saved'))} className={`${act} ${post.saved ? 'text-brand-ink' : ''}`}><Bookmark size={19} fill={post.saved ? 'currentColor' : 'none'} /></button>
            <button type="button" aria-label={t('مشاركة', 'Partager')} onClick={(e) => { e.stopPropagation(); sh.open(); }} className={act}><Share size={18} /></button>
          </div>
        </div>
      </div>
      <div onClick={(e) => e.stopPropagation()}>
        {sh.node}
        <MenuSheet open={menu} onClose={() => setMenu(false)} title={t('خيارات المنشور', 'Options de la publication')} items={[
          post.mine && { icon: <Pencil size={20} />, label: t('تعديل', 'Modifier'), run: () => useStore.setState({ composer: { edit: post } }) },
          post.can_moderate && { icon: <Pin size={20} />, label: post.pinned ? t('إلغاء التثبيت', 'Désépingler') : t('تثبيت في المجموعة', 'Épingler dans le groupe'), run: () => run(async () => { await rpc('pin_post', { p_id: post.id, p_on: !post.pinned }); patchPost(post.id, (p) => ({ ...p, pinned: !p.pinned })); await qc.invalidateQueries({ queryKey: ['pinned'] }); }) },
          { icon: <Link2 size={20} />, label: t('نسخ الرابط', 'Copier le lien'), run: () => copy(`${location.origin}/post/${post.id}`, t('نُسخ الرابط', 'Lien copié')) },
          !post.mine && !guest && { icon: <Flag size={20} />, label: t('إبلاغ عن المنشور', 'Signaler la publication'), run: () => useStore.setState({ report: { type: 'post', id: String(post.id) } }) },
          !post.mine && !guest && post.author && { icon: <Ban size={20} />, label: t(`حظر ${post.author.name}`, `Bloquer ${post.author.name}`), danger: true, run: () => run(async () => { await rpc('block', { p_user: post.author!.id, p_on: true }); await qc.invalidateQueries({ queryKey: ['feed'] }); }, t('تم الحظر', 'Compte bloqué')) },
          (post.mine || post.can_moderate) && { icon: <Trash2 size={20} />, label: t('حذف', 'Supprimer'), danger: true, run: () => setDel(true) },
        ]} />
        <Confirm open={del} onClose={() => setDel(false)} title={t('حذف المنشور؟', 'Supprimer la publication ?')} text={t('يُحذف مع تعليقاته وصوره، ولا يمكن استرجاعه.', 'Elle disparaîtra avec ses commentaires et ses images, définitivement.')} action={t('حذف', 'Supprimer')}
          onYes={() => run(async () => { await rpc('delete_post', { p_id: post.id }); patchPost(post.id, () => null); if (detail) nav(-1); }, t('حُذف المنشور', 'Publication supprimée'))} />
      </div>
    </article>
  );
});
