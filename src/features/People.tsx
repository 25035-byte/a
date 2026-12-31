import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { rpc } from '@/lib/api';
import { qc, useAct } from '@/lib/hooks';
import { count, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Group, Mini } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { GroupIcon } from '@/ui/icons';
import { Button } from '@/ui/kit';
import { Name } from '@/ui/Name';

export function FollowBtn({ id, followed, back }: { id: string; followed: boolean; back?: boolean }) {
  const { t } = useT(); const [on, setOn] = useState(followed); const { busy, run } = useAct();
  return <Button size="sm" v={on ? 'line' : 'solid'} disabled={busy} aria-pressed={on} onClick={async (e) => { e.preventDefault(); e.stopPropagation(); setOn(!on); if (await run(() => rpc('follow', { p_user: id, p_on: !on }))) { void qc.invalidateQueries({ queryKey: ['profile'] }); void qc.invalidateQueries({ queryKey: ['feed', 'following'] }); } else setOn(on); }}>{on ? t('تتابعه', 'Abonné') : back ? t('ردّ المتابعة', 'Suivre en retour') : t('متابعة', 'Suivre')}</Button>;
}
export function Person({ u, children, sub }: { u: Mini & { bio?: string }; children?: ReactNode; sub?: ReactNode }) {
  return <div className="flex items-center gap-3 px-4 py-2.5"><Link to={`/u/${u.username}`} className="flex min-w-0 flex-1 items-center gap-3"><Avatar u={u} size={44} /><span className="min-w-0 flex-1"><Name u={u} className="max-w-full leading-5" /><span className="block truncate text-[13px] leading-5 text-muted">{sub ?? <><bdi>@{u.username}</bdi>{u.bio ? `  ${u.bio}` : ''}</>}</span></span></Link>{children}</div>;
}
export function GroupRow({ g, children }: { g: Group; children?: ReactNode }) {
  const { ar } = useT();
  return <div className="flex items-center gap-3 px-4 py-2.5"><Link to={`/g/${g.slug}`} className="flex min-w-0 flex-1 items-center gap-3"><GroupIcon g={g} /><span className="min-w-0"><span className="block truncate font-semibold leading-5">{ar ? g.name : (g.name_fr ?? g.name)}</span><span className="block truncate text-[13px] leading-5 text-muted">{count(g.members, 'عضو واحد', 'عضوان', 'أعضاء', 'عضوًا', 'membre', 'membres')}</span></span></Link>{children}</div>;
}
export function JoinBtn({ g }: { g: Group }) {
  const { t } = useT(); const { busy, run } = useAct(); const [st, setSt] = useState(g.state);
  if (st === 'active') return null;
  return <Button size="sm" v={st === 'pending' ? 'line' : 'soft'} busy={busy} disabled={st === 'pending'} onClick={() => run(async () => { const x = await rpc<Group>('group_join', { p_slug: g.slug }); setSt(x.state); void qc.invalidateQueries({ queryKey: ['groups'] }); void qc.invalidateQueries({ queryKey: ['group', g.slug] }); })}>{st === 'pending' ? t('بانتظار الموافقة', 'En attente') : g.private ? t('طلب انضمام', 'Demander') : t('انضمام', 'Rejoindre')}</Button>;
}
export const useTags = () => useQuery({ queryKey: ['tags'], queryFn: () => rpc<{ tag: string; count: number }[]>('trending_tags') });
export const usePeople = () => useQuery({ queryKey: ['people'], queryFn: () => rpc<(Mini & { bio: string })[]>('suggested_people'), staleTime: 300_000 });
export const useQuestion = () => { const on = useStore((s) => s.status === 'in'); return useQuery({ queryKey: ['question'], queryFn: () => rpc<{ id: number; ar: string; fr: string; answers: number; answered: boolean } | null>('daily_question'), enabled: on, staleTime: 300_000 }); };
export function DailyQuestion() {
  const { t, ar } = useT(); const { data: q } = useQuestion();
  if (!q) return null;
  return <section className="bg-saffron-soft px-4 py-3.5"><p className="text-[13px] font-medium text-saffron">{t('سؤال اليوم', 'La question du jour')}</p><h2 className="mt-0.5 text-[17px] font-semibold leading-7 text-balance">{ar ? q.ar : q.fr}</h2><div className="mt-2 flex items-center gap-4 text-sm"><button type="button" onClick={() => useStore.setState({ composer: { kind: 'question', question: q } })} className="tap h-8 rounded-full bg-saffron px-4 font-semibold text-white dark:text-bg">{q.answered ? t('إجابة أخرى', 'Répondre encore') : t('أجب', 'Répondre')}</button><Link to="/question" className="font-medium text-saffron underline underline-offset-4">{q.answers ? count(q.answers, 'إجابة واحدة', 'إجابتان', 'إجابات', 'إجابة', 'réponse', 'réponses') : t('كن أول من يجيب', 'Soyez le premier')}</Link></div></section>;
}
