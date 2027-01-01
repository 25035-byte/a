// Original rules engine for the traditional race game. Positions: -1 yard; 0–50 track; 51–56 home lane.
export type Ludo = { players: number; turn: number; dice: number|null; pieces: number[][]; winner: number|null; rolls: number };
export const STARTS=[0,13,26,39];
export const SAFE=new Set([0,8,13,21,26,34,39,47]);
export const createLudo=(players:number):Ludo=>{if(!Number.isInteger(players)||players<2||players>4)throw Error('players');return {players,turn:0,dice:null,pieces:Array.from({length:players},()=>[-1,-1,-1,-1]),winner:null,rolls:0}};
export const trackIndex=(player:number,pos:number)=> (STARTS[player]+pos)%52;
export const legalMoves=(s:Ludo)=>s.winner!==null||s.dice===null?[]:s.pieces[s.turn].flatMap((p,i)=>p===-1?s.dice===6?[i]:[]:p<56&&p+s.dice!<=56?[i]:[]);
const advance=(s:Ludo)=>({...s,turn:(s.turn+1)%s.players,dice:null,rolls:0});
export function roll(s:Ludo,n:number):Ludo {if(s.winner!==null||s.dice!==null||!Number.isInteger(n)||n<1||n>6)throw Error('roll');const next={...s,dice:n,rolls:n===6?s.rolls+1:0};if(next.rolls>=3)return advance(next);return legalMoves(next).length?next: n===6?{...next,dice:null}:advance(next)}
export function move(s:Ludo,piece:number):Ludo {if(!legalMoves(s).includes(piece))throw Error('move'); const pieces=s.pieces.map(a=>[...a]);const at=pieces[s.turn][piece];const next=at===-1?0:at+s.dice!;pieces[s.turn][piece]=next;let captured=false;if(next<51){const k=trackIndex(s.turn,next);if(!SAFE.has(k))for(let a=0;a<s.players;a++)if(a!==s.turn)for(let b=0;b<4;b++){const pos=pieces[a][b];if(pos>=0&&pos<51&&trackIndex(a,pos)===k){pieces[a][b]=-1;captured=true}}}if(pieces[s.turn].every(p=>p===56))return {...s,pieces,winner:s.turn,dice:null};const updated={...s,pieces,dice:null};return s.dice===6||captured||next===56?updated:advance(updated)}
export function randomDie(){const v=new Uint8Array(1);do{crypto.getRandomValues(v)}while(v[0]>=252);return v[0]%6+1}
// 52 public cells, clockwise, and six-cell lanes. Coordinates are zero-based in a 15 × 15 board.
export const TRACK: [number,number][]=[[6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],[8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0]];
export const LANES: [number,number][][]=[Array.from({length:6},(_,i)=>[7,i+1]),Array.from({length:6},(_,i)=>[i+1,7]),Array.from({length:6},(_,i)=>[7,13-i]),Array.from({length:6},(_,i)=>[13-i,7])];
export const YARDS: [number,number][]=[[1,1],[1,10],[10,10],[10,1]];
export const position=(player:number,piece:number,step:number):[number,number]=>{if(step<0){const [r,c]=YARDS[player];return [r+Math.floor(piece/2)*3,c+(piece%2)*3]}return step<51?TRACK[trackIndex(player,step)]:LANES[player][step-51]};
