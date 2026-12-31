import { Briefcase, Cloud, Code2, Gamepad2, GraduationCap, HeartHandshake, HelpCircle, MapPin, Palette, Scale, Trophy, Users, type LucideIcon } from 'lucide-react';
import { HUES } from './Art';
import type { Lang } from '@/lib/types';

export const ICONS: Record<string, LucideIcon> = { users: Users, cloud: Cloud, graduation: GraduationCap, map: MapPin, code: Code2, trophy: Trophy, briefcase: Briefcase, scale: Scale, gamepad: Gamepad2, palette: Palette, help: HelpCircle, heart: HeartHandshake };
export const CATS: [string, string, string, string][] = [
  ['feelings', 'فضفضة', 'Confidences', 'cloud'], ['university', 'الجامعة', 'Université', 'graduation'], ['nouakchott', 'نواكشوط', 'Nouakchott', 'map'], ['tech', 'التقنية', 'Tech', 'code'], ['sports', 'الرياضة', 'Sport', 'trophy'],
  ['jobs', 'العمل', 'Emploi', 'briefcase'], ['society', 'المجتمع', 'Société', 'scale'], ['games', 'الألعاب', 'Jeux', 'gamepad'], ['culture', 'الثقافة والفن', 'Culture', 'palette'], ['advice', 'نصائح', 'Conseils', 'help']];
export const catName = (k: string, l: Lang) => { const c = CATS.find((x) => x[0] === k); return c ? c[l === 'ar' ? 1 : 2] : k; };
export function GroupIcon({ g, size = 44 }: { g: { icon: string | null; hue: number }; size?: number }) {
  const I = ICONS[g.icon ?? 'users'] ?? Users;
  return <span className="inline-flex shrink-0 items-center justify-center text-white" style={{ width: size, height: size, borderRadius: size * 0.22, background: HUES[g.hue % HUES.length] }}><I size={size * 0.48} strokeWidth={1.9} /></span>;
}
