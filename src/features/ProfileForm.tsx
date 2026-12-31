import { Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/api';
import { useAct } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Me } from '@/lib/types';
import { ACCENTS, Avatar, FRAMES, PREMIUM_FRAMES } from '@/ui/Art';
import { PLUS_ACCENTS, PLUS_FRAMES } from '@/ui/plusAssets';
import { CATS } from '@/ui/icons';
import { Area, Button, Chip, Field, Sheet } from '@/ui/kit';
import { AvatarStudio } from './AvatarStudio';
import { CoverPick } from './CoverPick';
export function ProfileForm({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { t, lang } = useT(); const me = useStore((s) => s.me)!; const pick = (m: Me) => ({ name: m.name, bio: m.bio, avatar: m.avatar, frame: m.frame, cover: m.cover, accent: m.accent, interests: m.interests }); const [f, setF] = useState(() => pick(me)); const [av, setAv] = useState(false); const { busy, run } = useAct(); const up = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p })); const lock = me.flags.premium && !me.premium;
  useEffect(() => { if (open) setF(pick(useStore.getState().me!)); }, [open]);
  return (
    <Sheet open={open} onClose={onClose} wide title={t('تعديل الملف', 'Modifier le profil')} footer={<Button className="w-full" busy={busy} disabled={f.name.trim().length < 2} onClick={() => run(async () => { useStore.setState({ me: await rpc<Me>('update_profile', { p: Object.fromEntries(Object.entries(f).filter(([k,v])=>JSON.stringify(v)!==JSON.stringify(me[k as keyof Me]))) }) }); onSaved(); onClose(); }, t('حُفظ الملف', 'Profil enregistré'))}>{t('حفظ', 'Enregistrer')}</Button>}>
      <div className="space-y-6">
        <div className="flex items-center gap-4"><Avatar u={f} size={76} /><Button size="sm" v="soft" onClick={() => setAv(true)}>{t('تغيير الشخصية', 'Changer de personnage')}</Button></div>
        <div><p className="mb-2.5 text-sm font-medium">{t('الإطار', 'Cadre')}</p><div className="no-bar -mx-5 flex gap-4 overflow-x-auto px-5 py-1.5">{FRAMES.map((x) => { const l = (!me.premium && PLUS_FRAMES.includes(x)) || (lock && PREMIUM_FRAMES.includes(x)); return <button key={x} type="button" disabled={l} aria-label={x} aria-pressed={f.frame === x} onClick={() => up({ frame: x })} className={`relative rounded-full ${f.frame === x ? 'outline-2 outline-offset-[7px] outline-brand' : ''}`}><Avatar u={{ avatar: f.avatar, frame: x }} size={46} />{l && <span className="absolute -bottom-1 -end-1 rounded-full bg-saffron p-1 text-white"><Lock size={11} /></span>}</button>; })}</div></div>
        <Field label={t('الاسم المستعار', 'Pseudo')} value={f.name} maxLength={30} onChange={(e) => up({ name: e.target.value })} hint={t(`المعرف @${me.username} ثابت ولا يتغير.`, `L’identifiant @${me.username} ne change pas.`)} />
        <Area label={t('النبذة', 'Bio')} rows={3} max={200} value={f.bio} onChange={(e) => up({ bio: e.target.value })} />
        <CoverPick plus={me.premium} value={f.cover} onChange={(cover) => up({ cover })} />
        <div><p className="mb-2 text-sm font-medium">{t('لون الملف', 'Couleur du profil')}</p><div className="flex flex-wrap gap-3.5">{Object.entries(ACCENTS).filter(([k])=>me.premium||!(k in PLUS_ACCENTS)).map(([k, c]) => <button key={k} type="button" aria-label={k} aria-pressed={f.accent === k} onClick={() => up({ accent: k })} style={{ background: c }} className={`size-8 rounded-full ${f.accent === k ? 'outline-2 outline-offset-2 outline-brand' : ''}`} />)}</div></div>
        <div><p className="mb-2 text-sm font-medium">{t('الاهتمامات', 'Centres d’intérêt')}</p><div className="flex flex-wrap gap-2">{CATS.map((c) => { const on = f.interests.includes(c[0]); return <Chip key={c[0]} on={on} onClick={() => up({ interests: on ? f.interests.filter((x) => x !== c[0]) : [...f.interests, c[0]] })}>{lang === 'ar' ? c[1] : c[2]}</Chip>; })}</div></div>
      </div>
      <Sheet open={av} onClose={() => setAv(false)} title={t('اختر شخصيتك', 'Votre personnage')} footer={<Button className="w-full" onClick={() => setAv(false)}>{t('تم', 'OK')}</Button>}><AvatarStudio plus={me.premium} value={f.avatar} onChange={(avatar) => up({ avatar })} /></Sheet>
    </Sheet>
  );
}
