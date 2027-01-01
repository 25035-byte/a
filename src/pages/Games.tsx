import { useEffect, useRef, useState } from 'react';
import { Bot, ChevronRight, Dices, Gamepad2, RotateCcw, Tent, Trophy, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createLudo, legalMoves, move, position, randomDie, roll, TRACK, LANES, SAFE, YARDS, type Ludo } from '@/lib/ludo';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { Button, Head } from '@/ui/kit';
import { Avatar } from '@/ui/Art';

const COLORS=['#D9A32C','#237AB9','#D84B52','#238B68'];
type Session = { mode: 'solo'|'local'; game: Ludo; lastDie:number|null };
const fresh = (mode:Session['mode']='solo', n=2):Session => ({mode,game:createLudo(n),lastDie:null});
function restore(key:string):Session {
  try {
    const s=JSON.parse(sessionStorage.getItem(key)??'null') as Session|null;
    if(s && ['solo','local'].includes(s.mode) && [2,3,4].includes(s.game.players) && s.game.pieces.length===s.game.players &&
      s.game.pieces.every(p=>p.length===4&&p.every(x=>Number.isInteger(x)&&x>=-1&&x<=56)) &&
      Number.isInteger(s.game.turn)&&s.game.turn>=0&&s.game.turn<s.game.players &&
      (s.game.dice===null||[1,2,3,4,5,6].includes(s.game.dice)) &&
      (s.game.winner===null||s.game.winner>=0&&s.game.winner<s.game.players)) return s;
  } catch { /* storage unavailable */ }
  return fresh();
}
export function LudoBoard({game,canMove,onMove,name}:{game:Ludo;canMove:boolean;onMove:(i:number)=>void;name:(i:number)=>string}){
  const {t}=useT(); const legal=canMove?legalMoves(game):[];
  return <div dir="ltr" className="ludo-board" aria-label={t('لوحة لودو','Plateau Ludo')}>
    <div className="ludo-grid">
      {YARDS.map(([r,c],i)=><div key={i} className="ludo-yard" style={{gridRow:`${r}/${r+6}`,gridColumn:`${c}/${c+6}`,background:COLORS[i],opacity:i<game.players?1:.35}}><div className="ludo-yard-in">{[0,1,2,3].map(n=><span key={n}/>)}</div></div>)}
      {TRACK.map(([r,c],i)=><div key={i} className="ludo-cell" style={{gridRow:r+1,gridColumn:c+1,background:[0,13,26,39].includes(i)?COLORS[[0,13,26,39].indexOf(i)]:undefined}}>{SAFE.has(i)?'★':''}</div>)}
      {LANES.map((cells,p)=>cells.map(([r,c],i)=><div key={`${p}-${i}`} className="ludo-cell" style={{gridRow:r+1,gridColumn:c+1,background:COLORS[p]}}/>))}
      <div className="ludo-center" style={{gridRow:'7 / 10',gridColumn:'7 / 10'}}><Trophy size={17}/></div>
    </div>
    {game.pieces.map((a,p)=>a.map((step,j)=>{
      const [r,c]=position(p,j,step);const active=p===game.turn&&legal.includes(j);
      const shared=a.filter(x=>x===step).length>1&&step>=0;
      return <button key={`${p}-${j}`} type="button" aria-label={t(`${name(p)} قطعة ${j+1}`,`${name(p)} pion ${j+1}`)} disabled={!active} onClick={()=>onMove(j)} className={`ludo-piece ${active?'ludo-piece-active':''}`} style={{left:`${(c+.5)/15*100+(shared?(j-1.5)*.8:0)}%`,top:`${(r+.5)/15*100+(shared?(j%2-.5)*1.1:0)}%`,background:COLORS[p]}}>{j+1}</button>;
    }))}
  </div>;
}
export default function Games(){
  const {t}=useT();const me=useStore(s=>s.me);const key='mj_ludo_'+(me?.id??'guest');
  const [s,setS]=useState<Session>(()=>restore(key)); const {game,mode,lastDie}=s;
  const [setup,setSetup]=useState(false);const [players,setPlayers]=useState(game.players);const [choice,setChoice]=useState(mode);
  const bot=mode==='solo'&&game.turn!==0&&game.winner===null;
  const locked=useRef(false);
  const name=(n:number)=>mode==='solo'?(n===0?(me?.name??t('أنت','Vous')):t(`الكمبيوتر ${n}`,`Ordinateur ${n}`)):t(`اللاعب ${n+1}`,`Joueur ${n+1}`);
  const legal=legalMoves(game);
  useEffect(()=>{try{sessionStorage.setItem(key,JSON.stringify(s))}catch{/* storage disabled */}},[s,key]);
  useEffect(()=>{if(!bot||setup)return;const timer=setTimeout(()=>setS(prev=>{
    const g=prev.game;if(g.winner!==null||prev.mode!=='solo'||g.turn===0)return prev;
    if(g.dice===null){const d=randomDie();return {...prev,game:roll(g,d),lastDie:d}}
    const moves=legalMoves(g);const best=moves.sort((a,b)=>g.pieces[g.turn][b]-g.pieces[g.turn][a])[0];return best===undefined?prev:{...prev,game:move(g,best)};
  }),650);return()=>clearTimeout(timer)},[s,bot,setup]);
  const throwDice=()=>{if(locked.current||bot||game.dice!==null||game.winner!==null)return;locked.current=true;const d=randomDie();setS(x=>x.game.dice===null&&x.game.winner===null&&x.game.turn===game.turn?{...x,game:roll(x.game,d),lastDie:d}:x);setTimeout(()=>{locked.current=false},250)};
  const movePiece=(j:number)=>{if(bot)return;setS(x=>legalMoves(x.game).includes(j)&&x.game.turn===game.turn?{...x,game:move(x.game,j)}:x)};
  return <><Head title={t('لودو','Ludo')}><Link to="/tents" aria-label={t('الخيام','Salons')} className="flex size-11 items-center justify-center text-brand-ink"><Tent size={23}/></Link></Head>
    <div className="game-screen">
      <div className="game-toolbar"><div><h2>{t('لودو','Ludo')}</h2><p>{mode==='solo'?t('ضد الكمبيوتر','Contre l’ordinateur'):t('على نفس الهاتف','Sur cet appareil')} · {game.players} {t('لاعبين','joueurs')}</p></div><Button v="line" size="sm" onClick={()=>setSetup(v=>!v)}><RotateCcw size={16}/>{t('مباراة جديدة','Nouvelle partie')}</Button></div>
      {setup&&<section className="rounded-xl border border-line bg-card p-3"><div className="mb-3 grid grid-cols-2 gap-2">{(['solo','local'] as const).map(m=><button key={m} onClick={()=>setChoice(m)} aria-pressed={choice===m} className={`flex min-h-12 items-center justify-center gap-2 rounded-lg border px-2 font-semibold ${choice===m?'border-brand bg-soft text-brand-ink':'border-line'}`}>{m==='solo'?<Bot size={20}/>:<Users size={20}/>} {m==='solo'?t('ضد الكمبيوتر','Ordinateur'):t('مع الأصدقاء','Entre amis')}</button>)}</div><p className="mb-2 text-sm">{t('عدد اللاعبين','Joueurs')}</p><div className="mb-3 grid grid-cols-3 gap-2">{[2,3,4].map(n=><button key={n} aria-pressed={players===n} onClick={()=>setPlayers(n)} className={`h-11 rounded-lg border ${players===n?'border-brand bg-soft text-brand-ink':'border-line'}`}>{n}</button>)}</div><div className="flex gap-2"><Button className="flex-1" onClick={()=>{setS(fresh(choice,players));setSetup(false)}}><Gamepad2 size={18}/>{t('ابدأ','Commencer')}</Button><Button v="line" onClick={()=>setSetup(false)}>{t('إلغاء','Annuler')}</Button></div></section>}
      <div className="game-players">{game.pieces.map((p,i)=><div key={i} className={`game-player ${game.turn===i&&game.winner===null?'game-player-current':''}`}><span className="game-player-avatar" style={{borderColor:COLORS[i]}}>{i===0&&mode==='solo'&&me?<Avatar u={me} size={34}/>:mode==='solo'?<Bot size={21}/>:<Users size={20}/>}</span><div className="min-w-0"><b className="block truncate">{name(i)}</b><small>{p.filter(x=>x===56).length}/4</small></div></div>)}</div>
      <LudoBoard game={game} canMove={!bot&&!setup} onMove={movePiece} name={name}/>
      <div className="game-controls">
        <div className="game-die" aria-label={t('قيمة النرد','Valeur du dé')}>{lastDie??'–'}</div>
        <div className="min-w-0 flex-1"><p aria-live="polite" className="font-semibold">{game.winner!==null?<><Trophy size={17} className="inline text-saffron"/> {t('فاز','Victoire')} {name(game.winner)}</>:bot?t(`${name(game.turn)} يلعب…`,`${name(game.turn)} joue…`):t(`دور ${name(game.turn)}`,`Tour : ${name(game.turn)}`)}</p>
          <p className="text-sm text-muted">{game.winner!==null?t('يمكنك بدء مباراة أخرى','Vous pouvez recommencer'):game.dice!==null?t('اختر قطعة للتحريك','Choisissez un pion'):t('ارمِ النرد. تحتاج إلى 6 للخروج.','Lancez le dé. Il faut un 6 pour sortir.')}</p>
        </div>
        <Button disabled={bot||game.dice!==null||game.winner!==null||setup} onClick={throwDice} className="game-roll"><Dices size={22}/>{t('رمي النرد','Lancer')}</Button>
      </div>
      {!bot&&legal.length>0&&<div className="grid grid-cols-4 gap-2" aria-label={t('القطع المتاحة','Pions disponibles')}>{[0,1,2,3].map(j=><button key={j} disabled={!legal.includes(j)} onClick={()=>movePiece(j)} className="h-11 rounded-lg border border-line bg-card font-semibold disabled:opacity-35" aria-label={t(`تحريك القطعة ${j+1}`,`Déplacer le pion ${j+1}`)}><span className="me-1 inline-block size-3 rounded-full" style={{background:COLORS[game.turn]}}/>{j+1}</button>)}</div>}
      <Link to="/tents" className="flex items-center gap-3 rounded-xl border border-line bg-card p-3"><Tent className="text-brand-ink" size={24}/><div className="flex-1"><b>{t('الخيام','Salons')}</b><p className="text-sm text-muted">{t('اكتشف جلسات المجتمع والألعاب','Découvrez les salons et les jeux')}</p></div><ChevronRight size={19} className="flip"/></Link>
    </div>
  </>;
}
