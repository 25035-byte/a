import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.CHROME??'/usr/bin/chromium',args:['--no-sandbox']});
const base=process.env.APP_URL??'http://127.0.0.1:4180';
const now=new Date().toISOString();
const me={id:'00000000-0000-4000-8000-000000000001',username:'testuser',name:'أحمد تجريبي',avatar:'v1-0-0-0-0-0',frame:'none',level:0,staff:false,premium:false,verified:false,bio:'أهلاً بكم',cover:'p-0-0',accent:'nila',lang:'ar',role:'user',interests:[],minor:false,settings:{inbox:true},followers:21,following:13,posts:2,created_at:now,reputation:0,flags:{}};
const peer={...me,id:'00000000-0000-4000-8000-000000000002',username:'friend',name:'مريم',last_seen:now,accepted:true,delivered_id:1,read_id:1,blocked:false};
const post={id:1,kind:'post',anon:false,author:peer,mine:false,body:'مرحباً بكم في مجهول. هذا منشور لاختبار الواجهة فقط.',images:[],tags:[],ask_body:null,group:null,question:null,poll:null,likes:7,comments:1,reposts:2,liked:false,reposted:false,saved:false,comment_policy:'everyone',can_comment:true,pinned:false,expires_at:null,removed:false,can_moderate:false,created_at:now,edited_at:null};
const group={id:1,slug:'tech',name:'التقنية',name_fr:'Technologie',description:'مجتمع للتقنية',description_fr:'Communauté tech',icon:'tech',hue:1,cover:'p-0-1',category:'tech',private:false,official:false,members:35,posts:4,created_at:now,state:'active',role:'member',rules:'احترم الآخرين'};
const msg={id:1,conv_id:'test-chat',sender:peer,kind:'text',body:'أهلاً! كيف حالك؟',media:null,deleted:false,created_at:now,edited:false,reply:null,reactions:[]};
const conv={id:'test-chat',kind:'dm',title:null,title_fr:null,hue:1,icon:null,group_slug:null,state:'active',role:'member',pinned:false,muted:false,archived:false,read_id:1,last_at:now,members:2,unread:1,last:msg,peer};
const notif={id:1,type:'like',actor:peer,post_id:1,comment_id:null,data:{},read:false,created_at:now,group:null,excerpt:'تجربة العرض'};
const errors=[];let count=0;
const routes=['/','/explore','/groups','/g/tech','/messages','/messages/test-chat','/notifications','/inbox','/u/testuser','/post/1','/confessions','/today','/settings','/settings/privacy','/settings/notifications','/settings/security','/settings/verify','/settings/plus','/tents','/games','/legal/privacy'];
const samples=['/','/groups','/messages/test-chat','/u/testuser','/settings','/settings/plus','/games'];
try{
for(const [lang,theme] of [['ar','light'],['fr','dark']]){
const ctx=await browser.newContext({viewport:{width:390,height:844},colorScheme:theme,isMobile:true,hasTouch:true,serviceWorkers:'block'});
await ctx.addInitScript(({lang,theme})=>{localStorage.setItem('mj_in','1');localStorage.setItem('mj_prefs',JSON.stringify({lang,theme,v:2}));const mm=matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{matches:true,media:q,addEventListener(){},removeEventListener(){}}:mm(q)},{lang,theme});
await ctx.route('**/api/auth/refresh',r=>r.fulfill({json:{token:'test-token',expires_in:3600}}));
await ctx.route('**/rest/v1/rpc/**',r=>{const fn=r.request().url().split('/').pop();const values={me_get:{...me,lang},feed:{items:[post],next:null},badges:{notifications:1,asks:1,messages:1,requests:0,reports:0},next_ad:null,get_profile:{...me,is_me:true,can_follow:false,can_dm:false,blocked:false,inbox:true},groups_list:[group,{...group,id:2,slug:'culture',name:'ثقافة',name_fr:'Culture',hue:2,cover:'p-1-2'}],group_get:group,get_post:post,conv_list:[conv],conv_get:conv,messages_list:[msg,{...msg,id:2,sender:me,body:'بخير، شكراً لك.'}],notifications_list:[notif],asks_list:[{id:1,body:'ما هو هوايتك؟',flagged:false,created_at:now}],stories_tray:[{key:'peer',mine:false,seen:false,author:peer,can_reply:true,items:[{id:1,body:'قصة اختبارية',image:null,bg:0,anon:false,created_at:now,seen:false,liked:false,likes:0,views:0}]}]};return r.fulfill({json:fn in values?values[fn]:[],headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}})});
await ctx.route('**/functions/v1/tent-bridge',r=>r.fulfill({json:[],headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}}));
const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));
for(const width of [320,360,375,390,393,412,430,768,1024,1440]){
await p.setViewportSize({width,height:844});
for(const path of routes){
await p.goto(base+path);await p.locator(path==="/"?".native-composer":path.startsWith("/legal")?"h1":"#main").first().waitFor({timeout:12000}); await p.waitForTimeout(170);
const failed=await p.getByText(/تعذر عرض هذه الصفحة|Impossible d’afficher cette page/).count(); assert.equal(failed,0,path+' error screen');
assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),path+' overflow '+width+' '+lang);
if(path==='/games'){const board=p.locator('.ludo-board');await board.waitFor();assert.equal(await board.locator('button.game-die').count(),1);assert.equal(await p.locator('.game-controls,.game-roll').count(),0);const box=await board.boundingBox(),die=await board.locator('.game-die').boundingBox();assert.ok(box.width>250&&Math.abs(box.width-box.height)<2&&die.x>box.x&&die.y>box.y&&die.x+die.width<box.x+box.width&&die.y+die.height<box.y+box.height);}
if(width===390&&samples.includes(path))await p.screenshot({path:'/tmp/Majhoul-native-'+lang+'-'+(path.replace(/\W/g,'')||'home')+'.png',fullPage:true});
count++;
}
console.log('PASS',lang,theme,width,routes.length,'routes');
}
await ctx.close();
}
assert.deepEqual(errors,[]);console.log('PASS',count,'route views, no uncaught page errors');
}finally{await browser.close()}
