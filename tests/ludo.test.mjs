import assert from 'node:assert/strict';
import {createLudo,roll,move,legalMoves,TRACK,LANES,position} from '../src/lib/ludo.ts';
assert.equal(new Set(TRACK.map(x=>x.join(','))).size,52);assert.equal(LANES.length,4);
let s=createLudo(4);assert.equal(roll(s,2).turn,1);s=roll(s,6);assert.deepEqual(legalMoves(s),[0,1,2,3]);s=move(s,0);assert.equal(s.pieces[0][0],0);assert.equal(s.turn,0);assert.throws(()=>move(s,0));s=roll(s,3);s=move(s,0);assert.equal(s.pieces[0][0],3);assert.equal(s.turn,1);assert.throws(()=>roll(s,7));
s=createLudo(2);s.pieces[0][0]=15;s.pieces[1][0]=3;s=move(roll(s,1),0);assert.equal(s.pieces[1][0],-1);assert.equal(s.turn,0);
s=createLudo(2);s.pieces[0]=[56,56,56,55];s=roll(s,2);assert.equal(s.turn,1);s={...s,turn:0};s=move(roll(s,1),3);assert.equal(s.winner,0);assert.deepEqual(legalMoves(s),[]);assert.throws(()=>roll(s,6));
for(let p=0;p<4;p++)for(let i=-1;i<=56;i++){const [r,c]=position(p,0,i);assert.ok(r>=0&&r<15&&c>=0&&c<15)}
console.log('PASS Ludo rules: roll, entry, turns, capture, exact finish, victory, invalid actions, board positions');
