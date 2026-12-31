import { ImagePlus } from 'lucide-react';
import { useRef } from 'react';
import { upload } from '@/lib/api';
import { useAct } from '@/lib/hooks';
import { compress } from '@/lib/images';
import { useT } from '@/lib/i18n';
import { COVERS, Cover, HUES } from '@/ui/Art';
import { PLUS_COVERS } from '@/ui/plusAssets';
import { Spinner } from '@/ui/kit';
export function CoverPick({ value, onChange, plus=false }: { value: string; onChange: (v: string) => void; plus?: boolean }) {
  const { t } = useT(); const inp = useRef<HTMLInputElement>(null); const { busy, run } = useAct(); const [k, h] = value.startsWith('p-') ? value.split('-').slice(1).map(Number) : [0, 0];
  return (
    <div><p className="mb-1.5 text-sm font-medium">{t('الغلاف', 'Couverture')}</p><Cover code={value} className="block h-24 w-full rounded-2xl" />
      <div className="mt-2 flex gap-2">{Array.from({ length: COVERS }, (_, i) => <button key={i} type="button" aria-label={t(`نقش ${i + 1}`, `Motif ${i + 1}`)} onClick={() => onChange(`p-${i}-${h}`)} className={`h-10 flex-1 overflow-hidden rounded-lg ${value === `p-${i}-${h}` ? 'outline-2 outline-offset-2 outline-brand' : ''}`}><Cover code={`p-${i}-${h}`} className="size-full" /></button>)}<button type="button" aria-label={t('رفع صورة', 'Importer une image')} onClick={() => inp.current?.click()} className="flex h-10 flex-1 items-center justify-center rounded-lg bg-surface">{busy ? <Spinner size={16} /> : <ImagePlus size={18} />}</button></div>
      <div className="mt-2.5 flex justify-between">{HUES.map((c, i) => <button key={c} type="button" aria-label={t(`لون ${i + 1}`, `Couleur ${i + 1}`)} onClick={() => onChange(`p-${k}-${i}`)} style={{ background: c }} className={`size-7 rounded-full ${h === i && value.startsWith('p-') ? 'outline-2 outline-offset-2 outline-brand' : ''}`} />)}</div>
      {plus&&<div className="mt-3 grid grid-cols-5 gap-2">{PLUS_COVERS.map((c,i)=><button type="button" key={c} aria-label={t('غلاف بلس '+(i+1),'Couverture Plus '+(i+1))} aria-pressed={value===c} onClick={()=>onChange(c)}><Cover code={c} className="h-12 w-full rounded-lg"/></button>)}</div>}<input ref={inp} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void run(async () => { const { blob } = await compress(f, 1500, 500_000); onChange(await upload('media', 'c', blob)); }); }} />
    </div>
  );
}
