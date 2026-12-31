import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { Comments } from '@/features/Comments';
import { PostItem } from '@/features/PostItem';
import { rpc } from '@/lib/api';
import { errorText, useT } from '@/lib/i18n';
import type { Post } from '@/lib/types';
import { Button, Empty, Failed, Head, PostSkeleton } from '@/ui/kit';
export default function PostPage() {
  const { id } = useParams(); const { t } = useT(); const nav = useNavigate(); const q = useQuery({ queryKey: ['post', Number(id)], queryFn: () => rpc<Post>('get_post', { p_id: Number(id) }) });
  return <div className="flex min-h-dvh flex-col"><Head title={t('منشور', 'Publication')} /><div className="flex flex-1 flex-col">{q.data ? <><PostItem post={q.data} detail /><div className="flex flex-1 flex-col"><Comments post={q.data} /></div></> : q.isPending ? <PostSkeleton n={2} /> : q.error?.message === 'not_found' ? <Empty title={t('المنشور غير متاح', 'Publication indisponible')} text={t('ربما حُذف أو انتهت مدته أو أنه في مجموعة خاصة.', 'Elle a pu être supprimée, expirer, ou appartenir à un groupe privé.')}><Button size="sm" onClick={() => nav('/')}>{t('إلى الرئيسية', 'Accueil')}</Button></Empty> : <Failed error={errorText(q.error)} retry={() => q.refetch()} />}</div></div>;
}
