import { chromium } from 'playwright-core';
import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
const root = resolve(process.env.MJ_DIST ?? 'dist');
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
const server = createServer(async (req,res) => {
  try {
    let p = resolve(root,'.'+new URL(req.url,'http://local').pathname);
    if(!p.startsWith(root+'/')) p = root+'/index.html';
    if(!(await stat(p).catch(()=>null))?.isFile()) p=root+'/index.html';
    const body=await readFile(p);res.writeHead(200,{'Content-Type':types[extname(p)]||'application/octet-stream'});res.end(body);
  } catch {res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base = 'http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
const sizes=[320,360,375,390,393,412,430,768,1024,1440];
const screenshots=process.env.SCREENSHOTS;
try{
  for(const width of sizes){
    const context=await browser.newContext({viewport:{width,height:width<768? (width===320?568:844):900},deviceScaleFactor:1, locale:'ar',isMobile:width<768,hasTouch:width<768,serviceWorkers:'block'});
    const page=await context.newPage();
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const calls=[];page.on('request',r=>{if(/\/api\/auth|\/rest\/v1|\/functions\/v1/.test(r.url()))calls.push(r.url());});
    await page.goto(base+'/post/123');
    await page.getByRole('button',{name:'تثبيت على Android'}).waitFor();
    assert.equal(await page.getByRole('link',{name:'إنشاء حساب'}).count(),0);
    const dims=await page.evaluate(()=>({w:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,h:document.documentElement.scrollHeight,ch:innerHeight}));
    assert.ok(dims.w<=dims.cw+1,'horizontal overflow '+width+' '+JSON.stringify(dims));
    if(width===390||width===320) assert.ok(dims.h<=dims.ch+1,'vertical overflow '+width+' '+JSON.stringify(dims));
    if(screenshots&&[320,390,430,1440].includes(width))await page.screenshot({path:screenshots+'/install-'+width+'.png'});
    await page.getByRole('button',{name:'تثبيت على iOS'}).click();
    await page.getByRole('dialog').waitFor();
    assert.ok(await page.getByText('اختر إضافة إلى الشاشة الرئيسية.').isVisible());
    if(screenshots&&width===390)await page.screenshot({path:screenshots+'/ios-390.png'});
    await page.getByRole('button',{name:'فهمت'}).click();
    await page.getByRole('button',{name:'تثبيت على Android'}).click();
    await page.getByRole('dialog').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(),0);
    await page.getByRole('button',{name:'Français'}).click();
    assert.equal(await page.locator('html').getAttribute('dir'),'ltr');
    if(screenshots&&width===390)await page.screenshot({path:screenshots+'/install-fr-390.png'});
    assert.deepEqual(calls,[]);assert.deepEqual(errors,[]);
    console.log('PASS browser gate, dialogs, RTL/LTR, geometry',width);
    await context.close();
  }
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'ar',serviceWorkers:'block'});
  await context.addInitScript(()=>{const match=window.matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: standalone)'?{matches:true,media:q,addEventListener(){},removeEventListener(){}}:match(q);});
  const page=await context.newPage();
  await page.goto(base+'/login');await page.getByText('مرحبًا بعودتك').waitFor();
  assert.equal(await page.getByRole('button',{name:'تثبيت على Android'}).count(),0);
  console.log('PASS emulated standalone login');
  await context.close();
  const full=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await full.addInitScript(()=>{const match=window.matchMedia.bind(window);window.matchMedia=q=>q==='(display-mode: fullscreen)'?{matches:true,media:q,addEventListener(){},removeEventListener(){}}:match(q);});
  const fullscreen=await full.newPage(); await fullscreen.goto(base+'/messages'); await fullscreen.getByRole('button',{name:'تثبيت على Android'}).waitFor();
  console.log('PASS fullscreen browser remains gated'); await full.close();
  const offline=await browser.newContext({viewport:{width:390,height:844},locale:'ar',serviceWorkers:'allow'});
  const offpage=await offline.newPage(); await offpage.goto(base); await offpage.getByRole('button',{name:'تثبيت على Android'}).waitFor();
  await offpage.waitForFunction(()=>!!navigator.serviceWorker.controller,{timeout:20000});
  const cached=await offpage.evaluate(async()=>{const keys=await caches.keys();const urls=(await Promise.all(keys.map(async k=>(await(await caches.open(k)).keys()).map(x=>x.url)))).flat();return urls;});
  assert.ok(cached.some(u=>u.endsWith('/offline.html')));assert.ok(!cached.some(u=>/\/api\/|\/rest\/|\/functions\/|\/storage\//.test(u)));
  await offline.setOffline(true);await offpage.goto(base+'/u/example');await offpage.getByRole('button',{name:'تثبيت على Android'}).waitFor();
  console.log('PASS actual service worker offline shell and cache boundaries'); await offline.close();
}finally{await browser.close();server.close();}
