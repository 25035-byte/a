import { useQuery } from '@tanstack/react-query';
import { Clock, Search, VenetianMask, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { FeedList } from '@/features/FeedList';
import { DailyQuestion, FollowBtn, GroupRow, JoinBtn, Person, usePeople, useQuestion, useTags } from '@/features/People';
import { rpc } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { count, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Group, Mini } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { CATS, ICONS } from '@/ui/icons';
import { Button, Empty, Head, IconBtn, RowSkeleton, Tabs } from '@/ui/kit';

const H = ({ children }: { children: string }) => <h2 className="px-4 pb-1 pt-5 text-[17px] font-semibold">{children}</h2>;
export default function Explore() {
  const { t, lang } = useT(); const [sp, setSp] = useSearchParams(); const [text, setText] = useState(sp.get('q') ?? ''); const q = useDebounced(text.trim(), 350); const [tab, setTab] = useState<'posts' | 'people' | 'groups'>('posts');
  const tags = useTags().data; const people = usePeople().data; const { data: groups } = useQuery({ queryKey: ['groups', 'suggested', '', ''], queryFn: () => rpc<Group[]>('groups_list', { p_mode: 'suggested' }) });
  const on = q.length > 1;
  return (
    <>
      <div className="sticky top-0 z-30 bg-bg pt-safe"><div className="flex h-14 items-center px-3"><label className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-surface ps-4 pe-1"><Search size={18} className="shrink-0 text-muted" /><input type="search" enterKeyHint="search" autoFocus={sp.has('focus')} value={text} onChange={(e) => { setText(e.target.value); setSp(e.target.value ? { q: e.target.value } : {}, { replace: true }); }} aria-label={t('بحث', 'Rechercher')} placeholder={t('منشورات، حسابات، مجموعات', 'Publications, comptes, groupes')} className="min-w-0 flex-1 bg-transparent [&::-webkit-search-cancel-button]:hidden" />{text && <IconBtn label={t('مسح', 'Effacer')} onClick={() => { setText(''); setSp({}, { replace: true }); }} className="size-8!"><X size={17} /></IconBtn>}</label></div>
        {on && <Tabs fill value={tab} onChange={setTab} tabs={[['posts', t('المنشورات', 'Publications')], ['people', t('الحسابات', 'Comptes')], ['groups', t('المجموعات', 'Groupes')]]} />}</div>
      {on ? <Results q={q} tab={tab} /> : <>
        <DailyQuestion />
        <div className="grid grid-cols-2 gap-px border-b border-line bg-line">
          <Link to="/confessions" className="tap flex items-center gap-3 bg-bg px-4 py-3.5 font-semibold"><VenetianMask size={22} className="text-brand-ink" />{t('الفضفضة', 'Confidences')}</Link>
          <Link to="/today" className="tap flex items-center gap-3 bg-bg px-4 py-3.5 font-semibold"><Clock size={21} className="text-acacia" />{t('ليوم واحد', 'Pour 24 heures')}</Link>
        </div>
        <H>{t('حسب اهتمامك', 'Par centre d’intérêt')}</H>
        <div className="no-bar flex gap-2 overflow-x-auto px-4 pb-1 pt-1">{CATS.map(([k, a, f, i]) => { const I = ICONS[i]; return <Link key={k} to={`/groups?c=${k}`} className="tap flex h-9 shrink-0 items-center gap-2 rounded-full border border-line px-3.5 text-sm font-medium"><I size={16} className="text-brand-ink" />{lang === 'ar' ? a : f}</Link>; })}</div>
        {!!tags?.length && <><H>{t('الوسوم الأكثر تداولًا', 'Mots-clés du moment')}</H>{tags.map((x, i) => <Link key={x.tag} to={`/tag/${encodeURIComponent(x.tag)}`} className="flex items-center gap-3 px-4 py-2 hover:bg-surface"><span className="w-5 text-sm tabular-nums text-muted">{i + 1}</span><bdi className="min-w-0 flex-1 truncate font-medium">#{x.tag}</bdi><span className="text-[13px] text-muted">{count(x.count, 'شخص واحد', 'شخصان', 'أشخاص', 'شخصًا', 'personne', 'personnes')}</span></Link>)}</>}
        {!!people?.length && <><H>{t('حسابات قد تهمك', 'Comptes suggérés')}</H>{people.slice(0, 5).map((u) => <Person key={u.id} u={u}><FollowBtn id={u.id} followed={false} /></Person>)}</>}
        {!!groups?.length && <><H>{t('مجموعات مقترحة', 'Groupes suggérés')}</H>{groups.slice(0, 5).map((g) => <GroupRow key={g.id} g={g}><JoinBtn g={g} /></GroupRow>)}</>}
        <H>{t('المنشورات الشائعة', 'Publications populaires')}</H><FeedList mode="trending" empty={<Empty title={t('لا شيء رائج هذا الأسبوع', 'Rien de populaire cette semaine')} />} />
      </>}
    </>
  );
}
function Results({ q, tab }: { q: string; tab: string }) {
  const { t } = useT(); const p = useQuery({ queryKey: ['sp', q], queryFn: () => rpc<(Mini & { bio: string; followed: boolean })[]>('search_people', { p_q: q }), enabled: tab === 'people' }); const g = useQuery({ queryKey: ['groups', 'discover', q, ''], queryFn: () => rpc<Group[]>('groups_list', { p_q: q }), enabled: tab === 'groups' });
  const none = <Empty title={t(`لا نتائج عن «${q}»`, `Aucun résultat pour « ${q} »`)} text={t('جرّب كلمة أقصر أو تهجئة أخرى.', 'Essayez un mot plus court ou une autre orthographe.')} />;
  if (tab === 'posts') return <FeedList mode="search" q={q} empty={none} />;
  if (tab === 'people') return p.isPending ? <RowSkeleton /> : p.data?.length ? <>{p.data.map((u) => <Person key={u.id} u={u}><FollowBtn id={u.id} followed={u.followed} /></Person>)}</> : none;
  return g.isPending ? <RowSkeleton /> : g.data?.length ? <>{g.data.map((x) => <GroupRow key={x.id} g={x}><JoinBtn g={x} /></GroupRow>)}</> : none;
}
export function TagPage() { const { tag = '' } = useParams(); const { t } = useT(); return <><Head title={<bdi>#{tag}</bdi>} /><FeedList mode="tag" id={tag} empty={<Empty title={t('لا منشورات بهذا الوسم', 'Aucune publication avec ce mot-clé')} />} /></>; }
export function Confessions() {
  const { t } = useT(); const go = () => useStore.setState({ composer: { kind: 'confession' } });
  return <><Head title={t('الفضفضة', 'Confidences')} sub={t('كل ما يُكتب هنا بلا أسماء', 'Tout s’écrit ici sans nom')}><Button size="sm" className="me-2" onClick={go}>{t('فضفض', 'Se confier')}</Button></Head><FeedList mode="confession" empty={<Empty art={<Avatar u={null} size={72} />} title={t('المكان هادئ', 'C’est calme ici')} text={t('اكتب ما يثقل عليك. لن يرى أحد حسابك.', 'Écrivez ce qui vous pèse. Personne ne verra votre compte.')}><Button size="sm" onClick={go}>{t('ابدأ الفضفضة', 'Commencer')}</Button></Empty>} /></>;
}
export function Today() {
  const { t } = useT(); const go = () => useStore.setState({ composer: { kind: 'story' } });
  return <><Head title={t('ليوم واحد', 'Pour 24 heures')} sub={t('تختفي من العرض بعد 24 ساعة', 'Disparaissent après 24 heures')}><Button size="sm" className="me-2" onClick={go}>{t('انشر', 'Publier')}</Button></Head><FeedList mode="story" empty={<Empty title={t('لا منشورات مؤقتة الآن', 'Rien pour le moment')} text={t('انشر شيئًا يبقى حتى الغد فقط.', 'Publiez quelque chose qui ne durera qu’un jour.')}><Button size="sm" onClick={go}>{t('انشر ليوم واحد', 'Publier pour 24 h')}</Button></Empty>} /></>;
}
export function QuestionPage() { const { t } = useT(); const { data } = useQuestion(); const nav = useNavigate(); return <><Head title={t('سؤال اليوم', 'La question du jour')} /><DailyQuestion />{data && <FeedList mode="question" id={data.id} empty={<Empty title={t('لا إجابات بعد', 'Pas encore de réponse')}><Button size="sm" v="line" onClick={() => nav('/')}>{t('العودة إلى الرئيسية', 'Retour à l’accueil')}</Button></Empty>} />}</>; }
