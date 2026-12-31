import { BadgeCheck, ShieldCheck } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Mini } from '@/lib/types';
export const LEVELS: [string, string][] = [['جديد', 'Nouveau'], ['مشارك', 'Actif'], ['موثوق', 'Fiable'], ['مميّز', 'Remarqué'], ['ركن المجتمع', 'Pilier']];
export const LEVEL_AT = [0, 10, 50, 200, 800];
export function Name({ u, className = '' }: { u: Mini | null; className?: string }) {
  const { t } = useT();
  if (!u) return <span className={`font-semibold ${className}`}>{t('مجهول', 'Anonyme')}</span>;
  return <span className={`inline-flex min-w-0 items-center gap-1 font-semibold ${className}`}><bdi className="truncate">{u.name}</bdi>{u.staff ? <ShieldCheck size={15} className="shrink-0 text-brand-ink" aria-label={t('من فريق الإشراف', 'Équipe de modération')} /> : u.premium && <BadgeCheck size={15} className="shrink-0 text-saffron" aria-label="Premium" />}</span>;
}
