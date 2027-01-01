import { useState } from 'react';
import { Check, Crown, Gem, Image, Palette, Sparkles, UserRound } from 'lucide-react';
import { Avatar, Cover } from '@/ui/Art';
import { PLUS_ACCENTS, PLUS_AVATARS, PLUS_COVERS, PLUS_FRAMES } from '@/ui/plusAssets';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';

type Tab = 'avatars'|'frames'|'covers'|'colors';
export function PlusPreview(){
  const {t}=useT(); const me=useStore(s=>s.me)!;
  const [avatar,setAvatar]=useState(PLUS_AVATARS[0]); const [frame,setFrame]=useState(PLUS_FRAMES[0]); const [cover,setCover]=useState(PLUS_COVERS[0]); const [accent,setAccent]=useState(PLUS_ACCENTS['plus-01']); const [tab,setTab]=useState<Tab>('avatars'); const [compare,setCompare]=useState(false);
  const tabs=[['avatars',UserRound,t('الشخصيات','Personnages'),PLUS_AVATARS.length],['frames',Gem,t('الإطارات','Cadres'),PLUS_FRAMES.length],['covers',Image,t('الأغلفة','Couvertures'),PLUS_COVERS.length],['colors',Palette,t('الألوان','Couleurs'),Object.keys(PLUS_ACCENTS).length]] as const;
  const selected = 'ring-2 ring-[var(--saffron)] ring-offset-2 ring-offset-card';
  return <section className="native-plus mt-5 space-y-5">
    <div className="plus-studio overflow-hidden rounded-2xl border border-line bg-card">
      <div className="flex items-center justify-between gap-2 px-4 py-3"><h2 className="flex items-center gap-2 font-bold"><Crown size={19} className="text-saffron"/>{t('استوديو مظهرك','Votre studio')}</h2><button type="button" aria-pressed={compare} onClick={()=>setCompare(!compare)} className="min-h-11 rounded-lg bg-surface px-3 text-sm font-medium">{compare?t('معاينة بلس','Voir Plus'):t('قبل / بعد','Avant / après')}</button></div>
      <div className="relative"><Cover code={compare?me.cover:cover} className="h-36 w-full"/>{!compare&&<span className="absolute end-3 top-3 flex items-center gap-1 rounded-md bg-[#2b2114] px-2 py-1 text-xs font-bold text-[#ffe3a0]"><Sparkles size={13}/> PLUS</span>}</div>
      <div style={{borderColor:compare?"transparent":accent}} className="plus-preview-profile px-5 pb-5"><div className="relative -mt-10 w-fit rounded-full bg-card p-2"><Avatar u={{avatar:compare?me.avatar:avatar,frame:compare?me.frame:frame}} size={80}/></div><h3 className="mt-2 text-xl font-bold text-ink">{me.name}</h3><bdi className="block text-sm text-muted">@{me.username}</bdi>{!compare&&<div className="mt-3 flex items-center gap-2 text-sm font-medium"><span className="size-5 rounded-full border border-line" style={{background:accent}}/>{t('لون الملف المختار','Couleur sélectionnée')}</div>}<p className="mt-2 text-sm text-muted">{compare?t('مظهرك الحالي','Votre apparence actuelle'):t('هذه معاينة فقط، لا تغيّر حسابك.','Aperçu uniquement, votre profil reste inchangé.')}</p></div>
    </div>
    <div role="tablist" aria-label={t('تخصيص بلس','Personnalisation Plus')} className="no-bar flex gap-2 overflow-x-auto pb-1">{tabs.map(([id,I,label,n])=><button role="tab" type="button" key={id} aria-selected={tab===id} onClick={()=>{setTab(id);setCompare(false)}} className={`flex min-h-16 min-w-[86px] flex-1 flex-col items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold ${tab===id?'border-saffron bg-saffron-soft text-saffron':'border-line bg-card text-muted'}`}><I size={22}/>{label} · {n}</button>)}</div>
    <div role="tabpanel" className="rounded-2xl border border-line bg-card p-3">
    {tab==='avatars'&&<div className="grid grid-cols-3 gap-3 min-[360px]:grid-cols-4 sm:grid-cols-5">{PLUS_AVATARS.map((a,i)=><button type="button" key={a} aria-label={t(`شخصية ${i+1}`,`Personnage ${i+1}`)} aria-pressed={avatar===a} onClick={()=>setAvatar(a)} className={`flex min-h-16 items-center justify-center rounded-xl bg-surface p-2 ${avatar===a?selected:''}`}><Avatar u={{avatar:a}} size={54}/></button>)}</div>}
    {tab==='frames'&&<div className="grid grid-cols-3 gap-4 sm:grid-cols-4">{PLUS_FRAMES.map((f,i)=><button type="button" key={f} aria-label={t(`إطار ${i+1}`,`Cadre ${i+1}`)} aria-pressed={frame===f} onClick={()=>setFrame(f)} className={`flex min-h-24 flex-col items-center justify-center gap-3 rounded-xl bg-surface p-3 ${frame===f?selected:''}`}><Avatar u={{avatar,frame:f}} size={54}/><span className="text-xs text-muted">{i+1}</span></button>)}</div>}
    {tab==='covers'&&<div className="grid grid-cols-2 gap-3">{PLUS_COVERS.map((c,k)=><button type="button" aria-label={t('نقش '+(k+1),'Motif '+(k+1))} aria-pressed={cover===c} key={c} onClick={()=>setCover(c)} className={`rounded-xl ${cover===c?selected:''}`}><Cover code={c} className="h-20 w-full rounded-xl"/></button>)}</div>}
    {tab==='colors'&&<div className="grid grid-cols-4 gap-3">{Object.entries(PLUS_ACCENTS).map(([k,c],i)=><button type="button" key={k} aria-label={t(`لون ${i+1}`,`Couleur ${i+1}`)} aria-pressed={accent===c} onClick={()=>setAccent(c)} className={`grid h-12 place-items-center rounded-xl ${accent===c?selected:''}`} style={{background:c}}>{accent===c&&<Check className="text-white" size={20}/>}</button>)}</div>}
    </div>
  </section>;
}
