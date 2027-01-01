const {PGlite}=await import(process.env.PGLITE_MODULE??'@electric-sql/pglite');
import assert from 'node:assert/strict';import fs from 'node:fs';
const db=new PGlite();await db.exec('create role anon;create role authenticated;create role service_role;');
for(const p of ['../supabase/temp-tents/001_identity.sql','../supabase/migrations/0010_tents.sql','../supabase/temp-tents/002_bridge.sql','../supabase/temp-tents/003_voice_stage.sql'])await db.exec(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const user=n=>({id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:'Test '+n,username:'mobile'+n,avatar:'v1-0-0-0-0-0',minor:false});
const call=async(n,a,args={})=>{await db.exec('set role service_role');try{const r=(await db.query('select public.tents_bridge_dispatch($1,$2,$3,$4) v',[JSON.stringify(user(n)),[],a,JSON.stringify(args)])).rows[0].v;if(r?.bridge_error)throw Error(r.bridge_error);return r}finally{await db.exec('reset role')}};
const room=await call(1,'tent_create',{p_title:'Existing voice',p_kind:'voice',p_theme:0});const c=(n,a,args={})=>call(n,a,{p_room:room,...args});
await c(2,'tent_join');await c(2,'tent_message',{p_body:'preserved message'});await c(2,'tent_raise',{p_raised:true});await c(1,'tent_seat',{p_user:user(2).id,p_grant:true});
await db.exec(fs.readFileSync(new URL('../supabase/temp-tents/004_voice_mobile.sql',import.meta.url),'utf8'));
let snap=await c(1,'tent_snapshot');assert.equal(snap.members.length,2);assert.equal(snap.members[1].slot,1);assert.equal(snap.messages[0].body,'preserved message');
for(let i=3;i<=36;i++){await c(i,'tent_join');if(i<=9){await c(i,'tent_raise',{p_raised:true});await c(1,'tent_seat',{p_user:user(i).id,p_grant:true})}}
snap=await c(1,'tent_snapshot');assert.equal(snap.members.length,36);assert.equal(snap.members.filter(x=>x.slot===null).length,27);assert.equal(snap.members.filter(x=>x.slot!==null).length,9);
await assert.rejects(()=>c(37,'tent_join'),/room_full/);await c(10,'tent_raise',{p_raised:true});await assert.rejects(()=>c(1,'tent_seat',{p_user:user(10).id,p_grant:true}),/stage_full/);await assert.rejects(()=>c(10,'tent_mute',{p_muted:false}),/not_allowed/);
const row=(await call(1,'tents_list')).find(r=>r.id===room);assert.equal(row.people,36);assert.equal(row.speakers,9);assert.equal(row.listeners,27);assert.equal(row.members.length,4);
const game=await call(1,'tent_create',{p_title:'Ludo',p_kind:'ludo',p_theme:0});for(let i=2;i<=4;i++)await call(i,'tent_join',{p_room:game});await assert.rejects(()=>call(5,'tent_join',{p_room:game}),/room_full/);
await db.close();console.log('PASS additive migration preserves room & chat; 36 users, 27 listeners, 9 seats, 37th rejected, mic protection, slim list, Ludo 4');
