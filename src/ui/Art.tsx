import { memo, useId } from 'react';
import { mediaUrl } from '@/lib/api';
import { PLUS_ACCENTS, PLUS_FRAMES } from './plusAssets';

/* Majhoul's characters: wrapped, hooded and masked heads, after the haouli and the melhfa.
   Key: v1-style-cloth-eyes-skin-bg */
const CLOTH = [['#5b3bc4', '#43299a', '#a48df0'], ['#1f4e8c', '#153a6b', '#7fb0e8'], ['#c4452f', '#97301f', '#f2a48f'], ['#1f8a62', '#146246', '#86d6b5'], ['#d99a1c', '#a87208', '#ffe0a0'],
  ['#2b2536', '#181321', '#8d83a3'], ['#c23b78', '#92265a', '#f3a2c6'], ['#e9e3f5', '#c9bfe0', '#8f7fc0'], ['#1594a3', '#0c6b77', '#94dde5'], ['#8a5a3b', '#664028', '#dcb28f']];
const SKIN = ['#6b4129', '#85532f', '#a56b3f', '#c48a5a', '#dca97c'];
const BG = ['#e4dcfa', '#d9e8fb', '#fbe0d8', '#d6f0e3', '#fdecc4', '#f8dcea', '#dfdce6', '#d5eef1'];
export const STYLES = 12, CLOTHS = CLOTH.length, EYES = 6, SKINS = SKIN.length, BGS = BG.length;
export const HUES = ['#256a2e', '#2a5a86', '#8a6420', '#1d6a72', '#4a6b2a', '#75503a', '#94402f', '#4b4b78', '#86345a'];
export const ACCENTS: Record<string, string> = { nila: '#256a2e', ocean: '#2a5f94', acacia: '#17706a', henna: '#a33c2c', saffron: '#86600f', rose: '#97345f', ...PLUS_ACCENTS };

export const randomAvatar = () => ['v1', STYLES, CLOTHS, EYES, SKINS, BGS].map((n) => (typeof n === 'number' ? Math.floor(Math.random() * n) : n)).join('-');
export const LIBRARY = ['0-0-0-1-4', '1-6-1-3-0', '2-3-4-2-5', '3-4-0-0-1', '4-5-5-3-2', '5-1-0-2-3', '6-2-2-1-7', '7-7-3-4-5', '8-8-1-0-4', '9-0-4-2-3', '10-9-0-4-1', '11-4-1-1-0', '0-2-3-3-1', '1-8-0-1-2', '7-1-1-0-4', '3-6-5-2-7', '6-5-1-4-0', '2-9-2-0-3', '5-3-3-3-5', '9-4-1-1-7'].map((x) => 'v1-' + x);

function Eyes({ k }: { k: number }) {
  const I = '#1a1322';
  const dot = (x: number, dx = 0) => <g key={x}><ellipse cx={x} cy={37} rx={4.2} ry={4} fill="#fff" /><circle cx={x + dx} cy={37} r={2.6} fill={I} /></g>;
  const arc = (x: number, d: string) => <path key={x} d={`M${x - 4} 38 ${d}`} fill="none" stroke={I} strokeWidth={2.4} strokeLinecap="round" />;
  switch (k) {
    case 1: return <>{arc(31, 'q4 -5 8 0')}{arc(49, 'q4 -5 8 0')}</>;
    case 2: return <>{[31, 49].map((x) => <g key={x}><path d={`M${x - 4.2} 36.5h8.4a4.2 4 0 0 1 -8.4 0z`} fill="#fff" /><circle cx={x} cy={38} r={2.1} fill={I} /><path d={`M${x - 4.6} 36.3h9.2`} stroke={I} strokeWidth={1.8} strokeLinecap="round" /></g>)}</>;
    case 3: return <>{dot(31)}{arc(49, 'q4 -5 8 0')}</>;
    case 4: return <>{dot(31, 1.5)}{dot(49, 1.5)}</>;
    case 5: return <>{dot(31)}{dot(49)}<path d="M26 32l8 2.4M54 32l-8 2.4" stroke={I} strokeWidth={2.2} strokeLinecap="round" /></>;
    default: return <>{dot(31)}{dot(49)}</>;
  }
}
function Weave({ c }: { c: string }) {
  return <path d="M22 58l4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4M22 66l4 4 4-4 4 4 4-4 4 4 4-4 4 4 4-4 4 4" fill="none" stroke={c} strokeWidth={1.8} strokeLinejoin="round" />;
}
/** The veiled figure every anonymous post is signed with. */
export function Veiled({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" className="shrink-0 rounded-full" aria-hidden>
      <rect width="80" height="80" fill="var(--veil)" />
      <path d="M8 80C9 60 18 57 20 40 21 24 28 13 40 13s19 11 20 27c2 17 11 20 12 40z" fill="var(--brand)" />
      <path d="M21 40c9 7 29 7 38 0M20 49c11 8 29 8 40 0M15 60c14 9 36 9 50 0" fill="none" stroke="var(--brand-ink)" strokeWidth="2" strokeLinecap="round" opacity=".55" />
      <path d="M27 31.5q13-6 26 0" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
// Premium portraits have individual silhouettes, garments, hairstyles and accessories.
const PORTRAITS = [
 ['turban','robe','beard','staff'],['melhfa','wrap','braids','earring'],['cap','robe','mustache','book'],['afro','jacket','smile','headphones'],['veil','wrap','eyes','pendant'],['hat','coat','beard','tea'],
 ['braids','shirt','smile','earring'],['helmet','sport','smile','medal'],['scarf','robe','beard','staff'],['bob','jacket','smile','glasses'],['crown','robe','beard','medal'],['hood','coat','eyes','pendant'],
 ['bun','wrap','smile','book'],['cap','sport','smile','headphones'],['turban','coat','mustache','tea'],['long','wrap','smile','earring'],['shaved','robe','beard','glasses'],['melhfa','robe','smile','pendant'],
 ['afro','shirt','smile','book'],['hat','jacket','mustache','medal'],['scarf','wrap','eyes','earring'],['braids','coat','smile','headphones'],['crown','wrap','smile','pendant'],['hood','sport','smile','medal'],
 ['bob','shirt','smile','tea'],['long','coat','smile','glasses'],['helmet','jacket','mustache','staff'],['veil','robe','eyes','book'],['bun','sport','smile','medal'],['shaved','jacket','mustache','headphones']
] as const;
function PremiumPortrait({p}:{p:number[]}) {
 const i=Math.max(0,Math.min(29,p[0]||0)), [hair,garment,face,accessory]=PORTRAITS[i]; const [c,d,l]=CLOTH[(p[1]||0)%CLOTHS]; const skin=SKIN[(p[3]||0)%SKINS]; const black='#241C25';
 return <><rect width="80" height="80" fill={BG[(p[4]||0)%BGS]}/><circle cx="40" cy="33" r="29" fill="#fff" opacity=".43"/><path d="M0 80Q15 55 40 55T80 80" fill={d}/><path d="M8 80Q12 62 28 57l12 17 12-17q16 5 20 23" fill={c}/>{garment==='robe'?<><path d="M20 61l20 17 20-17M24 63l16 12 16-12" stroke={l} strokeWidth="2" fill="none"/><path d="M15 80V69M65 80V69" stroke={l}/></>:garment==='wrap'?<path d="M6 78L56 56 80 72 57 80Z" fill={l}/>:garment==='jacket'?<path d="M24 59l16 19 16-19-8 21H32z" fill="#f3e7d6"/>:garment==='sport'?<path d="M13 70h14v4H13m40-4h14v4H53" fill={l}/>:<path d="M40 60v20" stroke={l} strokeWidth="3"/>}
 <path d="M33 51h14v12l-7 5-7-5z" fill={skin}/><ellipse cx="40" cy="36" rx="19" ry="23" fill={skin}/><path d="M23 32q4-4 11-2M46 30q7-2 11 2" stroke={black} strokeWidth="1.7" fill="none"/><Eyes k={(p[2]||0)%EYES}/><path d="M40 38l-2 7 4 1" stroke="#5d392f" strokeWidth="1" fill="none"/>{face==='beard'?<path d="M23 45q17 11 34 0v7q-4 12-17 12T23 52z" fill={black}/>:face==='mustache'?<path d="M30 48q5-6 10-3 5-3 10 3-6 4-10 0-4 4-10 0" fill={black}/>:face==='eyes'?<path d="M20 43q20 7 40 0v13q-20 13-40 0z" fill={d}/>:<path d="M34 50q6 6 12 0" fill="none" stroke="#592e2c" strokeWidth="1.8" strokeLinecap="round"/>}
 {hair==='turban'?<><path d="M17 29Q14 5 40 7 66 6 64 29L40 23Z" fill={c}/><path d="M18 25L55 10M26 28L63 17M21 18L44 8" stroke={l} strokeWidth="3"/><path d="M59 28l10 35-10 7-6-37" fill={d}/></>:hair==='melhfa'||hair==='veil'||hair==='scarf'?<><path d="M13 67L17 30Q18 8 40 7 62 8 64 30l4 37-12 4-3-28q2-22-13-24-15 2-13 24l-3 28z" fill={c}/><path d="M18 34Q24 11 42 13M57 39l5 23M19 61l6-18" stroke={l} strokeWidth="2" fill="none"/>{hair==='veil'&&<path d="M23 43q17 8 34 0v13l-17 6-17-6z" fill={d}/>}</>:hair==='crown'?<><path d="M20 29V8l11 9 9-12 9 12 11-9v21z" fill="#D7A52F" stroke="#FFF1AB" strokeWidth="2"/><path d="M40 15l5 6-5 6-5-6z" fill="#a73e5c"/></>:hair==='helmet'?<><path d="M14 31Q14 5 40 5T66 31L56 37V26H24v11z" fill={c}/><path d="M16 27h48M35 9h10" stroke={l} strokeWidth="4"/></>:hair==='cap'||hair==='hat'?<><path d="M20 30q0-23 20-23t20 23z" fill={hair==='hat'?d:c}/><path d="M13 27h54l-4 6H17z" fill={l}/></>:hair==='hood'?<path d="M12 70V34Q16 6 40 5 64 6 68 34v36L52 61V29L40 16 28 29v32z" fill={c}/>:hair==='afro'?<g fill={black}>{[0,1,2,3,4,5,6].map(n=><circle key={n} cx={18+n*7} cy={22-8*Math.sin(n*Math.PI/6)} r="10"/>)}</g>:hair==='braids'||hair==='long'||hair==='bob'?<><path d="M18 37Q12 10 40 9q28 1 22 28L49 22q-12 9-26 5z" fill={black}/><path d={hair==='bob'?'M18 26l-3 27h12l-2-24m37-3 3 27H53l2-24':'M19 26L14 68h12l3-38m32-4 5 42H54l-3-38'} fill={black}/>{hair==='braids'&&<path d="M18 39l8 22m36-22-8 22" stroke={l} strokeWidth="2" strokeDasharray="2 3"/>}</>:hair==='bun'?<><circle cx="40" cy="8" r="10" fill={black}/><path d="M20 29q0-20 20-20t20 20L43 20 20 29" fill={black}/></>:<path d="M23 17q17-13 34 0" stroke={black} strokeWidth="3" fill="none"/>}
 {accessory==='glasses'?<g fill="none" stroke={black} strokeWidth="2"><rect x="23" y="32" width="14" height="11" rx="4"/><rect x="43" y="32" width="14" height="11" rx="4"/><path d="M37 37h6"/></g>:accessory==='headphones'?<g stroke={l} strokeWidth="4" fill="none"><path d="M16 40V28q24-29 48 0v12"/><rect x="12" y="36" width="8" height="17" rx="4" fill={c}/><rect x="60" y="36" width="8" height="17" rx="4" fill={c}/></g>:accessory==='earring'?<g fill="none" stroke="#e4b94e" strokeWidth="2"><circle cx="21" cy="51" r="4"/><circle cx="59" cy="51" r="4"/></g>:accessory==='book'?<path d="M48 67l14-4 11 4v13H48zM62 63v17" fill="#f5dfb4" stroke="#714831"/>:accessory==='tea'?<><path d="M59 66h12l-2 14h-8z" fill="#d99741" stroke="#fff"/><path d="M61 63q5-6 8 0" stroke="#fff" fill="none"/></>:accessory==='staff'?<path d="M68 54v26" stroke="#c48a45" strokeWidth="4"/>:<><path d="M31 60l9 12 9-12" stroke="#f2c24d" strokeWidth="2" fill="none"/><circle cx="40" cy="73" r="4" fill="#efbf4c"/></>}
 </>;
}
export const Character = memo(function Character({ code, size = 40 }: { code: string; size?: number }) {
  const id = useId();
  const p = code.split('-').slice(1).map(Number);
  const exclusive=code.startsWith('v2-'); if(exclusive) return <svg width={size} height={size} viewBox="0 0 80 80" className="block shrink-0 rounded-full" aria-hidden><PremiumPortrait p={p}/></svg>; const st = p[0] ?? 0, [c, d, l] = CLOTH[(p[1] ?? 0) % CLOTHS], skin = SKIN[(p[3] ?? 0) % SKINS], bg = BG[(p[4] ?? 0) % BGS];
  const shape = st % 6, woven = st >= 6;
  const eyes = <Eyes k={(p[2] ?? 0) % EYES} />;
  const body = <><path d="M6 80C8 63 22 57 40 57s32 6 34 23z" fill={d} />{woven && <Weave c={l} />}</>;
  let head;
  if (shape === 0) head = <>{body}<path d="M58 40c8 6 8 22 4 34l-9 2c3-12 2-24-3-32z" fill={c} /><path d="M20 38c0-6 9-9 20-9s20 3 20 9v8c0 11-9 17-20 17S20 57 20 46z" fill={c} /><rect x="22" y="30" width="36" height="14" rx="7" fill={skin} />
    <path d="M17 30C15 17 27 9 40 9s25 8 23 21c-6 3-14 4-23 4s-17-1-23-4z" fill={c} /><path d="M19 27c10-8 25-13 38-13M18 21c9-4 18-9 27-11M30 33c10-3 22-8 32-14" stroke={d} strokeWidth="2.2" fill="none" strokeLinecap="round" /></>;
  else if (shape === 1) head = <><path d="M6 80C8 60 16 52 17 36 18 19 27 10 40 10s22 9 23 26c1 16 9 24 11 44z" fill={c} /><path d="M24 38c0-12 6-19 16-19s16 7 16 19-7 21-16 21-16-9-16-21z" fill={skin} /><path d="M22 43c10 4 26 4 36 0 1 14-5 24-18 24S21 57 22 43z" fill={d} /><path d="M20 30c4-9 11-14 20-14M58 47c3 8 4 16 3 26" stroke={l} strokeWidth="2" fill="none" strokeLinecap="round" />{woven && <Weave c={l} />}</>;
  else if (shape === 2) head = <>{body}<path d="M16 62C15 34 22 14 40 5c18 9 25 29 24 57-8 5-40 5-48 0z" fill={c} /><path d="M24 42c0-13 6-20 16-20s16 7 16 20-6 19-16 19-16-6-16-19z" fill={d} /><rect x="25" y="29" width="30" height="15" rx="7.5" fill={skin} /><path d="M40 5c-3 5-4 10-4 15" stroke={d} strokeWidth="2.2" strokeLinecap="round" fill="none" /></>;
  else if (shape === 3) head = <>{body}<circle cx="40" cy="37" r="20" fill={skin} /><path d="M19 32c0-13 9-21 21-21s21 8 21 21z" fill={l} /><rect x="17" y="27" width="46" height="7" rx="3.5" fill={d} /><circle cx="40" cy="10" r="4.5" fill={c} /><path d="M18 45c12 4 32 4 44 0v12c-10 7-34 7-44 0z" fill={c} /><path d="M52 52l10 20-9 2-7-19z" fill={d} /></>;
  else if (shape === 4) head = <>{body}<rect x="33" y="50" width="14" height="12" rx="5" fill={skin} /><circle cx="40" cy="36" r="20" fill={skin} /><path d="M20 34c-2-15 8-24 20-24s22 9 20 24c-3-8-9-12-14-13-7 3-18 4-26 13z" fill="#231a2c" /><path d="M20 34c6-4 14-4 20-1 6-3 14-3 20 1 0 8-5 12-11 12-4 0-7-2-9-5-2 3-5 5-9 5-6 0-11-4-11-12z" fill={c} /><path d="M34 51q6 4 12 0" stroke="#231a2c" strokeWidth="2" fill="none" strokeLinecap="round" /></>;
  else head = <>{body}<path d="M19 40c0-14 9-24 21-24s21 10 21 24-9 23-21 23-21-9-21-23z" fill={c} /><path d="M22 34c6-3 30-3 36 0v9c-8 4-28 4-36 0z" fill={skin} /><path d="M16 27c4-12 13-18 24-18s20 6 24 18c-8-3-16-4-24-4s-16 1-24 4z" fill={d} /><path d="M20 50c12 6 28 6 40 0" stroke={d} strokeWidth="2.2" fill="none" strokeLinecap="round" /></>;
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" className="block shrink-0" aria-hidden>
      <clipPath id={id}><circle cx="40" cy="40" r="40" /></clipPath>
      <g clipPath={`url(#${id})`}><rect width="80" height="80" fill={bg} />{head}{eyes}{exclusive&&<g fill="none" stroke={l} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">{st%5===0?<><path d="M8 69L17 60L25 69L17 78Z M55 69L63 60L72 69L63 78Z"/><path d="M10 73h14m32 0h14"/></>:st%5===1?<><path d="M7 76Q17 59 26 76M54 76Q63 59 73 76"/><circle cx="17" cy="72" r="2"/><circle cx="63" cy="72" r="2"/></>:st%5===2?<><path d="M10 69l11 9m-5-15 12 11m24 0 12-11m-5 15 11-9"/><path d="M25 74h30"/></>:st%5===3?<><path d="M8 73h16m-8-8v16m40-8h16m-8-8v16"/><circle cx="16" cy="73" r="5"/><circle cx="64" cy="73" r="5"/></>:<><path d="M5 76l7-7 7 7 7-7 7 7m14 0 7-7 7 7 7-7 7 7"/><path d="M25 65q15 12 30 0"/></>}</g>}</g>
    </svg>
  );
});

export const FRAMES = ['none', 'nila', 'henna', 'dots', 'gold', 'woven', 'stars', ...PLUS_FRAMES];
export const PREMIUM_FRAMES = ['gold', 'woven', 'stars', ...PLUS_FRAMES];
function Ring({ f }: { f: string }) {
  if(PLUS_FRAMES.includes(f)){const i=PLUS_FRAMES.indexOf(f), c=['#d3a84e','#7acfc4','#66a2f3','#ce83d0','#ef8f65'][i%5]; return <svg viewBox="0 0 100 100" className="pointer-events-none absolute -inset-[9%] h-[118%] w-[118%]" aria-hidden><circle cx="50" cy="50" r="47" fill="none" stroke={c} strokeWidth={i<5?4:3} strokeDasharray={i<5?undefined:i<10?'6 3': '1 4'} strokeLinecap="round"/><circle cx="50" cy="50" r="43" fill="none" stroke={c} strokeWidth="1.2"/>{Array.from({length:i%5+3},(_,j)=><g key={j} transform={`rotate(${360*j/(i%5+3)} 50 50)`}><path d={i<5?'M50 1l3 4-3 4-3-4z':i<10?'M47 4h6v6h-6z':'M50 1l2 3 4 1-3 3v4l-3-2-3 2V8l-3-3 4-1z'} fill={c}/></g>)}</svg>;}

  const c = { nila: '#3f9a4c', henna: '#c4452f', dots: '#5cc4b0', gold: '#d9a11c', woven: '#6fcb7e', stars: '#c9517f' }[f] ?? '#3f9a4c';
  const dash = { dots: '0.1 7.03', woven: '6 3.42', stars: '1.5 5' }[f];
  return <svg viewBox="0 0 100 100" className="pointer-events-none absolute -inset-[9%] h-[118%] w-[118%]" aria-hidden><circle cx="50" cy="50" r="47" fill="none" stroke={c} strokeWidth={f === 'stars' ? 6 : 4} strokeDasharray={dash} strokeLinecap={f === 'dots' ? 'round' : 'butt'} />{f === 'gold' && <circle cx="50" cy="50" r="43.5" fill="none" stroke="#f5d67b" strokeWidth="1.5" />}</svg>;
}
export function Avatar({ u, size = 40 }: { u: { avatar: string; frame?: string } | null; size?: number }) {
  if (!u) return <Veiled size={size} />;
  return <span className="relative inline-block shrink-0 rounded-full" style={{ width: size, height: size }}><Character code={u.avatar} size={size} />{u.frame && u.frame !== 'none' && <Ring f={u.frame} />}</span>;
}

/* Covers: flat patterns after the painted walls of Oualata */
export const COVERS = 5;
export const Cover = memo(function Cover({ code, className = '' }: { code: string; className?: string }) {
  const id = useId();
  if (code.startsWith('c/')) return <img src={mediaUrl(code)} alt="" className={`object-cover ${className}`} />;
  const [k, h] = code.split('-').slice(1).map(Number); const exclusive=code.startsWith('x-');
  const c = HUES[h % HUES.length] ?? HUES[0];
  const s = { fill: 'none', stroke: '#fff', strokeWidth: 2, opacity: 0.32 } as const;
  const motif = [
    <g key="0" {...s}><path d="M24 4l20 20-20 20L4 24z" /><path d="M24 14l10 10-10 10-10-10z" /><circle cx="24" cy="24" r="2" fill="#fff" /><path d="M0 0l6 6M48 0l-6 6M0 48l6-6M48 48l-6-6" /></g>,
    <g key="1" {...s}><path d="M-12 16q12-14 24 0t24 0 24 0M-12 32q12-14 24 0t24 0 24 0M-12 48q12-14 24 0t24 0 24 0M-12 0q12-14 24 0t24 0 24 0" /></g>,
    <g key="2" {...s}><path d="M24 8v32M8 24h32" /><circle cx="24" cy="24" r="9" /><circle cx="0" cy="0" r="5" /><circle cx="48" cy="0" r="5" /><circle cx="0" cy="48" r="5" /><circle cx="48" cy="48" r="5" /></g>,
    <g key="3" {...s}><path d="M4 48V26a20 20 0 0 1 40 0v22M13 48V27a11 11 0 0 1 22 0v21M24 48V30" /></g>,
    <g key="4" {...s}><path d="M0 12l12-12 12 12L36 0l12 12M0 28l12-12 12 12 12-12 12 12M0 44l12-12 12 12 12-12 12 12" /></g>,

    <g key="5" {...s}><path d="M0 24H48M24 0v48M12 12h24v24H12z"/><path d="M0 0l12 12m24 24 12 12M48 0 36 12M12 36 0 48"/></g>,
    <g key="6" {...s}><path d="M0 36Q12 4 24 36T48 36M0 16Q12-16 24 16T48 16"/><circle cx="24" cy="24" r="3"/></g>,
    <g key="7" {...s}><path d="M0 12l24 24 24-24M0 30l24-24 24 24"/><path d="M12 24l12-12 12 12-12 12z"/></g>,
    <g key="8" {...s}><circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="10"/><path d="M24 0v48M0 24h48"/></g>,
    <g key="9" {...s}><path d="M8 48V22L24 6l16 16v26M16 48V27l8-8 8 8v21"/><path d="M0 44h48"/></g>,
    <g key="10" {...s}><path d="M0 0l48 48M0 16l32 32M16 0l32 32M48 0 0 48"/><circle cx="24" cy="24" r="4"/></g>,
    <g key="11" {...s}><path d="M24 0l7 17 17 7-17 7-7 17-7-17-17-7 17-7z"/><circle cx="24" cy="24" r="6"/></g>,
    <g key="12" {...s}><path d="M0 38l12-16 9 7 13-20 14 29M0 44h48"/><circle cx="10" cy="9" r="5"/></g>,
    <g key="13" {...s}><path d="M0 10h48M0 19h48M0 29h48M0 38h48M4 10l8 9 8-9 8 9 8-9 8 9M4 29l8 9 8-9 8 9 8-9 8 9"/></g>,
    <g key="14" {...s}><path d="M0 24Q24 0 48 24Q24 48 0 24zM24 0Q0 24 24 48Q48 24 24 0z"/><circle cx="24" cy="24" r="4"/></g>,
  ][exclusive?k%15:k%COVERS];
  return <svg className={className} aria-hidden preserveAspectRatio="xMidYMid slice"><defs><pattern id={id} width="48" height="48" patternUnits="userSpaceOnUse">{motif}</pattern></defs><rect width="100%" height="100%" fill={c} /><rect width="100%" height="100%" fill={`url(#${id})`} /></svg>;
});

/** The logo: the letter م as a speech bubble with two eyes, white on a green tile. */
export function Mark({ size = 28 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 64 64" className="shrink-0" aria-hidden><rect width="64" height="64" rx="15" fill="var(--brand)" /><g transform="translate(12.5 12.5) scale(.62)"><path d="M38 40H21Q11 40 11 50V58" fill="none" stroke="#fff" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" /><circle cx="38" cy="26" r="23" fill="#fff" /><rect x="27" y="18" width="7.5" height="15" rx="3.75" fill="var(--brand)" /><rect x="41.5" y="18" width="7.5" height="15" rx="3.75" fill="var(--brand)" /></g></svg>;
}
