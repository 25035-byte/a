import { useQuery } from '@tanstack/react-query';
import { Fragment, type ReactNode } from 'react';
import { rpc } from '@/lib/api';
import { useFeed, useInView } from '@/lib/hooks';
import { errorText, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Post } from '@/lib/types';
import { Failed, PostSkeleton, Spinner } from '@/ui/kit';
import { PostItem } from './PostItem';

type Ad = { id: number; title: string; body: string; url: string | null; post: Post | null };
function AdSlot({ slot }: { slot: number }) {
  const { t } = useT(); const { data } = useQuery({ queryKey: ['ad', slot], queryFn: () => rpc<Ad | null>('next_ad'), staleTime: Infinity });
  if (!data) return null;
  const tag = <p className="px-4 pt-2 text-[13px] font-medium text-saffron">{t('إعلان ممول', 'Sponsorisé')}</p>;
  if (data.post) return <div className="border-b border-line bg-saffron-soft/40">{tag}<PostItem post={data.post} /></div>;
  return <aside className="border-b border-line bg-saffron-soft/40 pb-3">{tag}<div className="px-4 pt-1"><h3 className="font-semibold">{data.title}</h3>{data.body && <p className="text-sm">{data.body}</p>}{data.url && <a href={data.url} target="_blank" rel="noopener noreferrer sponsored" onClick={() => void rpc('ad_click', { p_id: data.id })} className="mt-1 inline-block text-sm font-semibold text-brand-ink underline underline-offset-4">{t('زيارة الموقع', 'Voir le site')}</a>}</div></aside>;
}
export function FeedList({ mode, id, q, empty, showGroup, ads }: { mode: string; id?: string | number; q?: string; empty: ReactNode; showGroup?: boolean; ads?: boolean }) {
  const f = useFeed(mode, id, q); const { t } = useT(); const adsOn = useStore((s) => !!s.me?.flags.ads) && ads;
  const ref = useInView(() => { if (f.hasNextPage && !f.isFetchingNextPage) void f.fetchNextPage(); }, !!f.hasNextPage);
  if (f.isPending) return <PostSkeleton />;
  if (f.isError && !f.data) return <Failed error={errorText(f.error)} retry={() => f.refetch()} />;
  const seen = new Set<number>(); const items = f.data.pages.flatMap((p) => p.items).filter((p) => !seen.has(p.id) && seen.add(p.id));
  if (!items.length) return <>{empty}</>;
  return (
    <div>
      {items.map((p, i) => <Fragment key={p.id}><PostItem post={p} showGroup={showGroup} />{adsOn && i % 12 === 5 && <AdSlot slot={i} />}</Fragment>)}
      <div ref={ref} className="flex h-24 items-center justify-center text-sm text-muted">{f.isFetchNextPageError ? <button type="button" onClick={() => f.fetchNextPage()} className="font-medium text-brand-ink">{t('تعذر التحميل، أعد المحاولة', 'Échec du chargement, réessayer')}</button> : f.hasNextPage ? <Spinner /> : t('وصلت إلى النهاية', 'Vous êtes à la fin')}</div>
    </div>
  );
}
