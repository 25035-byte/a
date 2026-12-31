import { useEffect, useState } from 'react';
import { rpc } from '@/lib/api';
import { qc, useAct } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import type { Group } from '@/lib/types';
import { HUES } from '@/ui/Art';
import { CATS, GroupIcon, ICONS } from '@/ui/icons';
import { Area, Button, Chip, Field, Sheet, Switch } from '@/ui/kit';
import { CoverPick } from './CoverPick';
export function GroupForm({ open, onClose, onSaved, g }: { open: boolean; onClose: () => void; onSaved: (g: Group) => void; g?: Group }) {
  const { t, lang } = useT(); const init = () => ({ name: g?.name ?? '', description: g?.description ?? '', rules: g?.rules ?? '', icon: g?.icon ?? 'users', hue: g?.hue ?? 0, cover: g?.cover ?? 'p-0-0', category: g?.category ?? 'society', private: g?.private ?? false });
  const [f, setF] = useState(init); const { busy, run } = useAct(); const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p })); // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) setF(init()); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} wide title={g ? t('إعدادات المجموعة', 'Réglages du groupe') : t('مجموعة جديدة', 'Nouveau groupe')} footer={<Button className="w-full" busy={busy} disabled={f.name.trim().length < 3} onClick={() => run(async () => { const r = await rpc<Group>('group_save', { p: { ...f, id: g?.id } }); await qc.invalidateQueries({ queryKey: ['groups'] }); onClose(); onSaved(r); })}>{g ? t('حفظ', 'Enregistrer') : t('إنشاء المجموعة', 'Créer le groupe')}</Button>}>
      <div className="space-y-5">
        <div className="flex items-end gap-3"><GroupIcon g={f} size={56} /><div className="flex-1"><Field label={t('الاسم', 'Nom')} value={f.name} maxLength={40} onChange={(e) => up({ name: e.target.value })} /></div></div>
        <div className="flex flex-wrap gap-2">{Object.entries(ICONS).map(([k, I]) => <button key={k} type="button" aria-label={k} aria-pressed={f.icon === k} onClick={() => up({ icon: k })} className={`tap flex size-10 items-center justify-center rounded-xl ${f.icon === k ? 'bg-brand text-on-brand' : 'bg-surface'}`}><I size={19} /></button>)}</div>
        <div className="flex justify-between">{HUES.map((c, i) => <button key={c} type="button" aria-label={t(`لون ${i + 1}`, `Couleur ${i + 1}`)} onClick={() => up({ hue: i })} style={{ background: c }} className={`size-7 rounded-full ${f.hue === i ? 'outline-2 outline-offset-2 outline-brand' : ''}`} />)}</div>
        <Area label={t('الوصف', 'Description')} rows={2} max={400} value={f.description} onChange={(e) => up({ description: e.target.value })} />
        <Area label={t('القوانين، قانون في كل سطر', 'Règles, une par ligne')} rows={3} max={1500} value={f.rules} onChange={(e) => up({ rules: e.target.value })} />
        <div><p className="mb-1.5 text-sm font-medium">{t('التصنيف', 'Catégorie')}</p><div className="flex flex-wrap gap-2">{CATS.map((c) => <Chip key={c[0]} on={f.category === c[0]} onClick={() => up({ category: c[0] })}>{lang === 'ar' ? c[1] : c[2]}</Chip>)}</div></div>
        <CoverPick value={f.cover} onChange={(cover) => up({ cover })} />
        <Switch on={f.private} onChange={(v) => up({ private: v })} label={t('مجموعة خاصة', 'Groupe privé')} hint={t('لا يرى المنشورات إلا الأعضاء، والانضمام بموافقتك أو برابط دعوة.', 'Seuls les membres voient les publications. Adhésion sur accord ou par lien.')} />
      </div>
    </Sheet>
  );
}
