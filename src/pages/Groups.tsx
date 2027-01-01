import { useQuery } from '@tanstack/react-query';
import { Plus, Search, Tent } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { JoinBtn } from '@/features/People';
import { GroupForm } from '@/features/GroupForm';
import { rpc } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { errorText, num, useT } from '@/lib/i18n';
import type { Group } from '@/lib/types';
import { Cover } from '@/ui/Art';
import { CATS, GroupIcon } from '@/ui/icons';
import { Button, Chip, Empty, Failed, Head, RowSkeleton, Tabs } from '@/ui/kit';
export default function Groups() {
  const { t, lang } = useT(); const [sp, setSp] = useSearchParams(); const c = sp.get('c') ?? ''; const nav = useNavigate(); const [mode, setMode] = useState<'mine' | 'discover'>(c ? 'discover' : 'mine'); const [text, setText] = useState(''); const q = useDebounced(text); const [form, setForm] = useState(false);
  const cat = mode === 'discover' ? c : ''; const r = useQuery({ queryKey: ['groups', mode, q, cat], queryFn: () => rpc<Group[]>('groups_list', { p_mode: mode, p_q: q, p_category: cat || null }) });
  return (
    <>
      <Head back={false} bare title={t('المجموعات', 'Groupes')}><Button size="sm" v="soft" className="me-2" onClick={() => setForm(true)}><Plus size={16} />{t('إنشاء', 'Créer')}</Button></Head>
      <Link to="/tents" className="native-social-link mx-3 my-3 flex min-h-16 items-center gap-3 rounded-2xl px-4 font-semibold"><Tent size={23}/>{t("الخيام والألعاب","Salons et jeux")}</Link>
      <Tabs fill value={mode} onChange={setMode} tabs={[['mine', t('مجموعاتي', 'Mes groupes')], ['discover', t('اكتشف', 'Découvrir')]]} />
      <label className="native-search mx-3 mt-3 flex h-12 items-center gap-2.5 rounded-xl bg-surface px-4"><Search size={17} className="text-muted" /><input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label={t('ابحث عن مجموعة', 'Rechercher un groupe')} placeholder={t('ابحث عن مجموعة', 'Rechercher un groupe')} className="min-w-0 flex-1 bg-transparent" /></label>
      {mode === 'discover' && <div className="no-bar flex gap-2 overflow-x-auto px-4 pt-3"><Chip on={!c} onClick={() => setSp({}, { replace: true })}>{t('الكل', 'Tous')}</Chip>{CATS.map((x) => <Chip key={x[0]} on={c === x[0]} onClick={() => setSp({ c: x[0] }, { replace: true })}>{lang === 'ar' ? x[1] : x[2]}</Chip>)}</div>}
      <div className="py-2">{r.isPending ? <RowSkeleton /> : r.isError ? <Failed error={errorText(r.error)} retry={() => r.refetch()} /> : r.data.length ? <div className="grid grid-cols-2 gap-3 px-3 min-[700px]:grid-cols-3">{r.data.map((g) => <article key={g.id} className="native-group-card min-w-0 overflow-hidden rounded-2xl border border-line bg-card"><Link to={`/g/${g.slug}`} className="block"><Cover code={g.cover || 'p-0-0'} className="block h-20 w-full" /><div className="px-3 pb-2"><span className="relative -mt-5 inline-block rounded-xl bg-card p-0.5"><GroupIcon g={g} size={38}/></span><h2 className="mt-1 line-clamp-2 min-h-10 font-semibold leading-5">{lang==='ar'?g.name:(g.name_fr??g.name)}</h2><p className="text-sm text-muted">{num(g.members)} {t('عضو','membres')}</p></div></Link>{g.state !== 'active' && <div className="px-2 pb-2 [&>button]:w-full [&>button]:whitespace-normal [&>button]:leading-4 [&>button]:px-1">{<JoinBtn g={g}/>}</div>}</article>)}</div> : <Empty title={mode === 'mine' && !q ? t('لم تنضم إلى مجموعة بعد', 'Vous n’avez rejoint aucun groupe') : t('لا مجموعات مطابقة', 'Aucun groupe trouvé')}>{mode === 'mine' && <Button size="sm" onClick={() => setMode('discover')}>{t('اكتشف المجموعات', 'Découvrir les groupes')}</Button>}</Empty>}</div>
      <GroupForm open={form} onClose={() => setForm(false)} onSaved={(g) => nav(`/g/${g.slug}`)} />
    </>
  );
}
