import { VenetianMask } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FeedList } from '@/features/FeedList';
import { DailyQuestion } from '@/features/People';
import { StoryTray } from '@/features/Stories';
import { TopBar, compose } from '@/features/Shell';
import { qc } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { Avatar } from '@/ui/Art';
import { Button, Empty, Pull, Tabs } from '@/ui/kit';
import { useNavigate } from 'react-router-dom';

type M = 'foryou' | 'following' | 'trending' | 'latest';
let last: M = 'foryou';
export default function Home() {
  const { t } = useT(); const me = useStore((s) => s.me); const nav = useNavigate(); const [mode, set] = useState<M>(last); const [sp, setSp] = useSearchParams();
  useEffect(() => { if (sp.has('compose')) { compose(); setSp({}, { replace: true }); } }, [sp, setSp]);
  const pick = (m: M) => { last = m; set(m); scrollTo({ top: 0 }); };
  const write = <Button size="sm" onClick={compose}>{t('اكتب منشورًا', 'Écrire')}</Button>;
  return (
    <>
      <TopBar><Tabs fill value={mode} onChange={pick} tabs={[['foryou', t('لك', 'Pour vous')], ['following', t('أتابعهم', 'Abonnements')], ['trending', t('الرائج', 'Tendances')], ['latest', t('الأحدث', 'Récent')]]} /></TopBar>
      <Pull onRefresh={() => Promise.all([qc.resetQueries({ queryKey: ['feed', mode] }), qc.invalidateQueries({ queryKey: ['question'] }), qc.invalidateQueries({ queryKey: ['stories'] })])}>
        <StoryTray />
        <div className="flex items-center gap-3 border-b border-line px-4 py-3"><Avatar u={me} /><button type="button" onClick={compose} className="h-10 min-w-0 flex-1 truncate text-start text-[17px] text-muted">{t('بمَ تفكر؟', 'À quoi pensez-vous ?')}</button><button type="button" onClick={() => useStore.setState({ composer: { kind: 'confession' } })} className="btn btn-soft h-10 px-3.5 text-[13px]"><VenetianMask size={16} />{t('فضفض', 'Se confier')}</button></div>
        {mode === 'foryou' && <DailyQuestion />}
        <FeedList key={mode} mode={mode} ads empty={mode === 'following' ? <Empty title={t('لم تتابع أحدًا بعد', 'Vous ne suivez personne')} text={t('تابع حسابات تعجبك لتجد منشوراتها هنا.', 'Suivez des comptes pour voir leurs publications ici.')}><Button size="sm" onClick={() => nav('/explore')}>{t('اكتشف حسابات', 'Découvrir des comptes')}</Button></Empty> : <Empty art={<Avatar u={null} size={72} />} title={t('لا منشورات هنا بعد', 'Aucune publication pour l’instant')} text={t('ابدأ أنت، وسيجد غيرك ما يردّ عليه.', 'Lancez-vous, d’autres auront de quoi répondre.')}>{write}</Empty>} />
      </Pull>
    </>
  );
}
