import { useInfiniteQuery } from '@tanstack/react-query';
import { AtSign, BadgeInfo, CircleCheck, Heart, Inbox, MessageCircle, Repeat2, UserPlus, Users } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { REASONS } from '@/features/ReportSheet';
import { rpc } from '@/lib/api';
import { qc, useInView } from '@/lib/hooks';
import { ago, errorText, useT, type T } from '@/lib/i18n';
import type { Badges, Notif } from '@/lib/types';
import { Avatar, Mark } from '@/ui/Art';
import { Empty, Failed, Head, Pull, RowSkeleton, Spinner } from '@/ui/kit';

const ICON = { like: [Heart, 'text-henna'], comment: [MessageCircle, 'text-brand-ink'], reply: [MessageCircle, 'text-brand-ink'], repost: [Repeat2, 'text-acacia'], follow: [UserPlus, 'text-brand-ink'], mention: [AtSign, 'text-brand-ink'], helpful: [CircleCheck, 'text-acacia'], ask: [Inbox, 'text-saffron'], answer: [Inbox, 'text-saffron'], message_request: [MessageCircle, 'text-brand-ink'], group_invite: [Users, 'text-brand-ink'], join_request: [Users, 'text-brand-ink'], join_approved: [Users, 'text-acacia'], admin: [BadgeInfo, 'text-brand-ink'] } as const;
function text(n: Notif, t: T, ar: boolean): [string, string?] {
  const g = n.group ? (ar ? n.group.name : (n.group.name_fr ?? n.group.name)) : ''; const what = n.comment_id ? t('تعليقك', 'votre commentaire') : t('منشورك', 'votre publication');
  switch (n.type) {
    case 'like': return [t(`أُعجب بـ${what}`, `a aimé ${what}`)]; case 'comment': return [t('علّق على منشورك', 'a commenté votre publication')]; case 'reply': return [t('ردّ على تعليقك', 'a répondu à votre commentaire')];
    case 'repost': return [t('أعاد نشر منشورك', 'a republié votre publication')]; case 'follow': return [t('بدأ متابعتك', 's’est abonné à vous')]; case 'mention': return [t('أشار إليك', 'vous a mentionné')]; case 'helpful': return [t('اختار تعليقك كإجابة مفيدة', 'a jugé votre commentaire utile')];
    case 'ask': return [t('وصلك سؤال مجهول', 'Vous avez reçu une question anonyme')]; case 'answer': return [t('أجاب عن سؤالك', 'a répondu à votre question')]; case 'message_request': return [t('يريد مراسلتك', 'souhaite vous écrire')];
    case 'group_invite': return [t(`دعاك إلى مجموعة ${g}`, `vous invite dans ${g}`)]; case 'join_request': return [t(`طلب الانضمام إلى ${g}`, `demande à rejoindre ${g}`)]; case 'join_approved': return [t(`قُبلت في مجموعة ${g}`, `Vous êtes accepté dans ${g}`)];
    default: { const d = n.data; const why = REASONS.find((r) => r[0] === d.reason); if (d.code === 'broadcast') return [ar ? d.ar : d.fr]; if (d.code === 'warning') return [t('تنبيه من الإدارة', 'Avertissement de l’équipe'), d.text]; if (d.code === 'content_removed') return [t('حُذف محتوى لك لمخالفته الشروط', 'Un de vos contenus a été retiré'), [why && (ar ? why[1] : why[2]), d.text].filter(Boolean).join(ar ? '، ' : ', ')]; if (d.code === 'group_removed_post') return [t(`حذف مشرفو ${g} منشورًا لك`, `Les modérateurs de ${g} ont retiré une publication`)]; return [t('إشعار من الإدارة', 'Message de l’équipe')]; }
  }
}
const link = (n: Notif) => n.type === 'follow' && n.actor ? `/u/${n.actor.username}` : n.type === 'ask' ? '/inbox' : n.type === 'message_request' ? `/messages/${n.data.conv_id}` : n.type === 'group_invite' ? `/join/${n.data.code}` : n.group && !n.post_id ? `/g/${n.group.slug}` : n.post_id ? `/post/${n.post_id}` : null;
export default function Notifications() {
  const { t, ar } = useT(); const q = useInfiniteQuery({ queryKey: ['notifications'], queryFn: ({ pageParam }) => rpc<Notif[]>('notifications_list', { p_before: pageParam }), initialPageParam: null as number | null, getNextPageParam: (l) => (l.length === 25 ? l.at(-1)!.id : undefined), staleTime: 0 });
  const all = q.data?.pages.flat() ?? []; const unread = all.some((n) => !n.read); const ref = useInView(() => { if (!q.isFetchingNextPage) void q.fetchNextPage(); }, !!q.hasNextPage);
  useEffect(() => { if (unread) rpc('notifications_read').then(() => qc.setQueryData<Badges>(['badges'], (b) => b && { ...b, notifications: 0 })).catch(() => undefined); }, [unread]);
  return <><Head title={t('الإشعارات', 'Notifications')} /><Pull onRefresh={() => q.refetch()}>{q.isPending ? <RowSkeleton n={8} /> : q.isError && !q.data ? <Failed error={errorText(q.error)} retry={() => q.refetch()} /> : !all.length ? <Empty title={t('لا إشعارات بعد', 'Aucune notification')} text={t('ستجد هنا كل تفاعل مع ما تكتبه.', 'Les réactions à vos publications apparaîtront ici.')} /> : all.map((n) => {
    const [I, c] = ICON[n.type as keyof typeof ICON] ?? ICON.admin; const [line, extra] = text(n, t, ar); const to = link(n); const person = n.actor || n.data.anon === ('true' as string) || (n.data as Record<string, unknown>).anon === true; const named = person && n.type !== 'ask';
    const inner = <><span className="relative h-fit shrink-0">{n.type === 'admin' || n.type === 'join_approved' ? <span className="flex size-11 items-center justify-center rounded-full bg-soft"><Mark size={24} /></span> : <Avatar u={n.actor} size={44} />}<span className={`absolute -bottom-1 -end-1 flex size-[22px] items-center justify-center rounded-full bg-bg ${c}`}><I size={15} strokeWidth={2.4} fill={n.type === 'like' ? 'currentColor' : 'none'} /></span></span><span className="min-w-0 flex-1"><span className="block leading-6">{named && <bdi className="font-semibold">{n.actor?.name ?? t('مجهول', 'Quelqu’un')} </bdi>}{line} <span className="text-[13px] text-muted">{ago(n.created_at)}</span></span>{(extra || (n.excerpt && n.type !== 'ask')) && <span dir="auto" className="line-clamp-2 text-sm text-muted">{extra || n.excerpt}</span>}</span></>;
    const cls = `native-notification flex gap-3 border-b border-line px-4 py-3 ${n.read ? '' : 'bg-soft/60'}`; return to ? <Link key={n.id} to={to} className={`tap ${cls}`}>{inner}</Link> : <div key={n.id} className={cls}>{inner}</div>; })}<div ref={ref} className="flex h-12 items-center justify-center text-muted">{q.isFetchingNextPage && <Spinner />}</div></Pull></>;
}
