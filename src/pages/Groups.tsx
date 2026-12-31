import { useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { GroupRow, JoinBtn } from '@/features/People';
import { GroupForm } from '@/features/GroupForm';
import { rpc } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { errorText, useT } from '@/lib/i18n';
import type { Group } from '@/lib/types';
import { CATS } from '@/ui/icons';
import { Button, Chip, Empty, Failed, Head, RowSkeleton, Tabs } from '@/ui/kit';
export default function Groups() {
  const { t, lang } = useT(); const [sp, setSp] = useSearchParams(); const c = sp.get('c') ?? ''; const nav = useNavigate(); const [mode, setMode] = useState<'mine' | 'discover'>(c ? 'discover' : 'mine'); const [text, setText] = useState(''); const q = useDebounced(text); const [form, setForm] = useState(false);
  const cat = mode === 'discover' ? c : ''; const r = useQuery({ queryKey: ['groups', mode, q, cat], queryFn: () => rpc<Group[]>('groups_list', { p_mode: mode, p_q: q, p_category: cat || null }) });
  return (
    <>
      <Head back={false} bare title={t('المجموعات', 'Groupes')}><Button size="sm" v="soft" className="me-2" onClick={() => setForm(true)}><Plus size={16} />{t('إنشاء', 'Créer')}</Button></Head>
      <Tabs fill value={mode} onChange={setMode} tabs={[['mine', t('مجموعاتي', 'Mes groupes')], ['discover', t('اكتشف', 'Découvrir')]]} />
      <label className="mx-4 mt-3 flex h-10 items-center gap-2.5 rounded-full bg-surface px-4"><Search size={17} className="text-muted" /><input type="search" value={text} onChange={(e) => setText(e.target.value)} aria-label={t('ابحث عن مجموعة', 'Rechercher un groupe')} placeholder={t('ابحث عن مجموعة', 'Rechercher un groupe')} className="min-w-0 flex-1 bg-transparent" /></label>
      {mode === 'discover' && <div className="no-bar flex gap-2 overflow-x-auto px-4 pt-3"><Chip on={!c} onClick={() => setSp({}, { replace: true })}>{t('الكل', 'Tous')}</Chip>{CATS.map((x) => <Chip key={x[0]} on={c === x[0]} onClick={() => setSp({ c: x[0] }, { replace: true })}>{lang === 'ar' ? x[1] : x[2]}</Chip>)}</div>}
      <div className="py-2">{r.isPending ? <RowSkeleton /> : r.isError ? <Failed error={errorText(r.error)} retry={() => r.refetch()} /> : r.data.length ? r.data.map((g) => <GroupRow key={g.id} g={g}>{g.state !== 'active' && <JoinBtn g={g} />}</GroupRow>) : <Empty title={mode === 'mine' && !q ? t('لم تنضم إلى مجموعة بعد', 'Vous n’avez rejoint aucun groupe') : t('لا مجموعات مطابقة', 'Aucun groupe trouvé')}>{mode === 'mine' && <Button size="sm" onClick={() => setMode('discover')}>{t('اكتشف المجموعات', 'Découvrir les groupes')}</Button>}</Empty>}</div>
      <GroupForm open={form} onClose={() => setForm(false)} onSaved={(g) => nav(`/g/${g.slug}`)} />
    </>
  );
}
