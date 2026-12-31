import { useInfiniteQuery } from '@tanstack/react-query';
import { CircleCheck, Flag, Heart, MoreHorizontal, Pencil, Reply, SendHorizontal, Trash2, VenetianMask, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { rpc } from '@/lib/api';
import { patchPost, qc, useAct } from '@/lib/hooks';
import { ago, count, errorText, useT } from '@/lib/i18n';
import { toast, useStore } from '@/lib/store';
import type { Comment, Post } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { Button, Empty, Failed, IconBtn, MenuSheet, RowSkeleton, Spinner } from '@/ui/kit';
import { Name } from '@/ui/Name';
import { Rich } from './Rich';

type Pages = { pages: Comment[][]; pageParams: number[] };
const key = (post: number, parent: number | null) => ['comments', post, parent ?? 0];
const patch = (post: number, id: number, f: (c: Comment) => Comment | null) => qc.setQueriesData<Pages>({ queryKey: ['comments', post] }, (d) => d && { ...d, pages: d.pages.map((p) => p.flatMap((c) => (c.id === id ? (f(c) ?? []) : c))) });
const useComments = (post: number, parent: number | null, enabled = true) => useInfiniteQuery({ queryKey: key(post, parent), enabled, queryFn: ({ pageParam }) => rpc<Comment[]>('comments_list', { p_post: post, p_parent: parent, p_after: pageParam }), initialPageParam: 0, getNextPageParam: (l) => (l.length === 20 ? l.at(-1)!.id : undefined) });

export function Comments({ post }: { post: Post }) {
  const { t } = useT(); const nav = useNavigate(); const { me, status } = useStore(); const q = useComments(post.id, null);
  const [to, setTo] = useState<Comment | null>(null); const [ed, setEd] = useState<Comment | null>(null); const [text, setText] = useState(''); const [anon, setAnon] = useState(false); const { busy, run } = useAct(); const ta = useRef<HTMLTextAreaElement>(null);
  const forced = post.anon && post.mine; const hidden = forced || anon;
  useEffect(() => { const x = ta.current; if (x) { x.style.height = 'auto'; x.style.height = `${Math.min(140, x.scrollHeight)}px`; } }, [text]);
  const send = () => run(async () => {
    if (ed) { const c = await rpc<Comment>('edit_comment', { p_id: ed.id, p_body: text }); patch(post.id, c.id, () => c); setEd(null); setText(''); return; }
    const c = await rpc<Comment>('add_comment', { p_post: post.id, p_body: text, p_parent: to?.id ?? null, p_anon: anon });
    if (to) { patch(post.id, to.id, (x) => ({ ...x, replies: x.replies + 1 })); setOpened((s) => new Set(s).add(to.id)); await qc.invalidateQueries({ queryKey: key(post.id, to.id) }); }
    else qc.setQueryData<Pages>(key(post.id, null), (d) => d && { ...d, pages: d.pages.map((p, i) => (i === d.pages.length - 1 ? [...p, c] : p)) });
    patchPost(post.id, (p) => ({ ...p, comments: p.comments + 1 })); setText(''); setTo(null);
  });
  const [opened, setOpened] = useState(new Set<number>());
  const ctx: Ctx = { post, reply: (c) => { setEd(null); setTo(c); setTimeout(() => ta.current?.focus()); }, edit: (c) => { setTo(null); setEd(c); setText(c.body); setTimeout(() => ta.current?.focus()); }, opened, toggle: (id) => setOpened((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }), guest: status !== 'in' };
  const all = q.data?.pages.flat() ?? [];
  return (
    <>
      <div className="min-h-40 flex-1 pb-4">
        {q.isPending ? <RowSkeleton n={4} /> : q.isError ? <Failed error={errorText(q.error)} retry={() => q.refetch()} /> : !all.length ? <Empty title={post.can_comment || ctx.guest ? t('لا تعليقات بعد', 'Pas encore de commentaire') : t('التعليقات مغلقة', 'Commentaires fermés')} text={post.can_comment ? t('كن أول من يردّ.', 'Soyez le premier à répondre.') : undefined} /> : all.map((c) => <Item key={c.id} c={c} ctx={ctx} depth={0} />)}
        {q.hasNextPage && <div className="flex justify-center py-3"><Button v="soft" size="sm" busy={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>{t('تعليقات أخرى', 'Plus de commentaires')}</Button></div>}
      </div>
      {ctx.guest ? <div className="sticky bottom-0 border-t border-line bg-bg p-3 pb-[max(12px,env(safe-area-inset-bottom))]"><Button className="w-full" onClick={() => nav('/login')}>{t('سجّل الدخول للتعليق', 'Connectez-vous pour commenter')}</Button></div> : post.can_comment && (
        <div className="sticky bottom-0 z-20 border-t border-line bg-bg pb-safe">
          {(to || ed) && <div className="flex items-center gap-2 px-4 pt-2 text-[13px] text-muted"><span className="min-w-0 flex-1 truncate">{ed ? t('تعديل تعليقك', 'Modification du commentaire') : t(`رد على ${to!.author?.name ?? 'مجهول'}`, `Réponse à ${to!.author?.name ?? 'Anonyme'}`)}</span><button type="button" aria-label={t('إلغاء', 'Annuler')} onClick={() => { setTo(null); if (ed) setText(''); setEd(null); }}><X size={17} /></button></div>}
          <div className="flex items-end gap-2 px-3 py-2">
            <button type="button" disabled={forced || !!ed} aria-pressed={hidden} aria-label={t('التعليق كمجهول', 'Commenter anonymement')} onClick={() => { setAnon(!anon); toast(anon ? t('ستعلّق باسمك المستعار', 'Vous commentez sous votre pseudo') : t('ستعلّق كمجهول', 'Vous commentez anonymement')); }} className="tap relative mb-0.5 rounded-full"><Avatar u={hidden ? null : me} size={36} /><span className={`absolute -bottom-1 -end-1 rounded-full border-2 border-bg p-0.5 ${hidden ? 'bg-brand text-on-brand' : 'bg-surface text-muted'}`}><VenetianMask size={11} /></span></button>
            <textarea id="comment-box" ref={ta} dir="auto" rows={1} maxLength={800} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('اكتب تعليقًا', 'Écrire un commentaire')} aria-label={t('اكتب تعليقًا', 'Écrire un commentaire')} className="max-h-36 min-h-10 flex-1 resize-none rounded-[20px] bg-surface px-4 py-2" />
            <IconBtn label={t('إرسال', 'Envoyer')} disabled={!text.trim() || busy} onClick={send} className="bg-brand text-on-brand hover:bg-brand">{busy ? <Spinner size={17} /> : <SendHorizontal size={18} className="flip" />}</IconBtn>
          </div>
        </div>)}
    </>
  );
}
interface Ctx { post: Post; reply: (c: Comment) => void; edit: (c: Comment) => void; opened: Set<number>; toggle: (id: number) => void; guest: boolean }
function Item({ c, ctx, depth }: { c: Comment; ctx: Ctx; depth: number }) {
  const { t } = useT(); const [menu, setMenu] = useState(false); const { run } = useAct(); const { post } = ctx; const open = ctx.opened.has(c.id); const kids = useComments(post.id, c.id, open);
  const like = async () => { const on = !c.liked; const ap = (v: boolean) => patch(post.id, c.id, (x) => ({ ...x, liked: v, likes: Math.max(0, x.likes + (v === x.liked ? 0 : v ? 1 : -1)) })); ap(on); try { await rpc('like_comment', { p_id: c.id, p_on: on }); } catch (e) { ap(!on); toast(errorText(e), 'error'); } };
  const small = depth > 0;
  return (
    <div className={depth ? (depth < 4 ? 'ps-9' : '') : 'px-4 pt-3.5'}>
      <div className={`flex gap-2.5 ${depth ? 'pt-3' : ''}`}>
        {c.author ? <Link to={`/u/${c.author.username}`} className="h-fit rounded-full" aria-label={c.author.name}><Avatar u={c.author} size={small ? 28 : 34} /></Link> : <Avatar u={null} size={small ? 28 : 34} />}
        <div className="min-w-0 flex-1">
          {c.gone ? <p className="py-1 text-sm text-muted">{t('تعليق محذوف', 'Commentaire supprimé')}</p> : <>
            <div className="flex items-center gap-1.5 text-sm leading-5"><Name u={c.author} />{c.op && <span className="shrink-0 rounded-md bg-soft px-1.5 text-xs font-medium text-brand-ink">{t('صاحب المنشور', 'Auteur')}</span>}<time className="shrink-0 text-[13px] text-muted">{ago(c.created_at)}</time></div>
            {c.helpful && <p className="mt-0.5 flex items-center gap-1 text-[13px] font-medium text-acacia"><CircleCheck size={14} />{t('إجابة مفيدة', 'Réponse utile')}</p>}
            <Rich text={c.body} clamp={400} />
            <div className="-ms-2 flex items-center text-[13px] text-muted">
              <button type="button" disabled={ctx.guest} aria-pressed={c.liked} aria-label={t('إعجاب', 'J’aime')} onClick={like} className={`tap flex h-8 items-center gap-1 rounded-full px-2 ${c.liked ? 'text-henna' : ''}`}><Heart size={15} fill={c.liked ? 'currentColor' : 'none'} />{c.likes || ''}</button>
              {post.can_comment && <button type="button" onClick={() => ctx.reply(c)} className="tap flex h-8 items-center gap-1 rounded-full px-2 font-medium"><Reply size={15} className="flip" />{t('رد', 'Répondre')}</button>}
              {!ctx.guest && <button type="button" aria-label={t('خيارات التعليق', 'Options')} onClick={() => setMenu(true)} className="tap flex h-8 items-center rounded-full px-2"><MoreHorizontal size={16} /></button>}
            </div></>}
        </div>
      </div>
      {c.replies > 0 && !open && <button type="button" onClick={() => ctx.toggle(c.id)} className="ms-11 h-8 text-[13px] font-medium text-brand-ink">{t('عرض ', 'Voir ')}{count(c.replies, 'رد واحد', 'ردّين', 'ردود', 'ردًا', 'réponse', 'réponses')}</button>}
      {open && (kids.isPending ? <div className="ps-11 pt-2 text-muted"><Spinner size={16} /></div> : <>{kids.data?.pages.flat().map((k) => <Item key={k.id} c={k} ctx={ctx} depth={depth + 1} />)}{kids.hasNextPage && <button type="button" onClick={() => kids.fetchNextPage()} className="ms-11 h-8 text-[13px] font-medium text-brand-ink">{t('ردود أخرى', 'Plus de réponses')}</button>}</>)}
      <MenuSheet open={menu} onClose={() => setMenu(false)} title={t('خيارات التعليق', 'Options du commentaire')} items={[
        post.mine && !c.mine && { icon: <CircleCheck size={20} />, label: c.helpful ? t('إلغاء تمييزه كإجابة مفيدة', 'Ne plus marquer comme utile') : t('تمييزه كإجابة مفيدة', 'Marquer comme réponse utile'), run: () => run(async () => { await rpc('mark_helpful', { p_id: c.id, p_on: !c.helpful }); patch(post.id, c.id, (x) => ({ ...x, helpful: !x.helpful })); }) },
        c.mine && { icon: <Pencil size={20} />, label: t('تعديل', 'Modifier'), run: () => ctx.edit(c) },
        !c.mine && { icon: <Flag size={20} />, label: t('إبلاغ عن التعليق', 'Signaler le commentaire'), run: () => useStore.setState({ report: { type: 'comment', id: String(c.id) } }) },
        (c.mine || post.mine || post.can_moderate) && { icon: <Trash2 size={20} />, label: t('حذف', 'Supprimer'), danger: true, run: () => run(async () => { await rpc('delete_comment', { p_id: c.id }); patch(post.id, c.id, (x) => (x.replies ? { ...x, gone: true, body: '', author: null } : null)); if (!c.replies) patchPost(post.id, (p) => ({ ...p, comments: Math.max(0, p.comments - 1) })); }, t('حُذف التعليق', 'Commentaire supprimé')) },
      ]} />
    </div>
  );
}
