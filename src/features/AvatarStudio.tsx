import { Dices } from 'lucide-react';
import { useState } from 'react';
import { useT } from '@/lib/i18n';
import { BGS, CLOTHS, Character, EYES, LIBRARY, SKINS, STYLES, randomAvatar } from '@/ui/Art';
import { Button, Chip } from '@/ui/kit';
export function AvatarStudio({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useT(); const [part, setPart] = useState(-1); const p = value.split('-').slice(1).map(Number); const N = [STYLES, CLOTHS, EYES, SKINS, BGS]; const names = [t('الشكل', 'Forme'), t('القماش', 'Tissu'), t('العينان', 'Yeux'), t('البشرة', 'Peau'), t('الخلفية', 'Fond')];
  const opts = part < 0 ? LIBRARY : Array.from({ length: N[part] }, (_, i) => ['v1', ...p.map((x, j) => (j === part ? i : x))].join('-'));
  return <div><div className="flex flex-col items-center gap-3"><Character code={value} size={104} /><Button size="sm" v="soft" onClick={() => onChange(randomAvatar())}><Dices size={17} />{t('شخصية عشوائية', 'Au hasard')}</Button></div><div className="no-bar -mx-5 mt-4 flex gap-2 overflow-x-auto px-5"><Chip on={part < 0} onClick={() => setPart(-1)}>{t('جاهزة', 'Prêts')}</Chip>{names.map((n, i) => <Chip key={n} on={part === i} onClick={() => setPart(i)}>{n}</Chip>)}</div><div className="mt-3 grid grid-cols-5 gap-3">{opts.map((c, i) => <button key={c} type="button" aria-label={t(`شخصية ${i + 1}`, `Personnage ${i + 1}`)} aria-pressed={c === value} onClick={() => onChange(c)} className={`tap flex aspect-square items-center justify-center rounded-full [&>svg]:size-full ${c === value ? 'outline-[3px] outline-offset-2 outline-brand' : ''}`}><Character code={c} size={60} /></button>)}</div></div>;
}
