// Only this temporary project's service role is used. The original project is read-only.
const ORIGINAL = "https://fgvpmnlluqvxcwhcramp.supabase.co";
const ORIGINAL_PUBLIC = "sb_publishable_B77lA3mB5RZmtIm_77fnuw_qjjkjHmq";
const ORIGIN = "https://a-phi-cyan.vercel.app";
const endpoint = Deno.env.get("SUPABASE_URL") ?? "";
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const actions = new Set(["tents_list","tent_create","tent_join","tent_raise","tent_seat","tent_snapshot","tent_leave","tent_kick","tent_mute","tent_message","tent_voice_connect","tent_voice_disconnect","tent_voice_mute","tent_signal","tent_start","tent_play"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cors = {"access-control-allow-origin":ORIGIN,"access-control-allow-headers":"authorization,apikey,content-type","access-control-allow-methods":"POST,OPTIONS","vary":"Origin","cache-control":"no-store"};
const output = (data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"content-type":"application/json"}});
const fail = (code:string,status=400)=>output({error:code},status);
const reqJson = async (url:string,auth:string,key:string,body:unknown)=> {
  const r=await fetch(url,{method:"POST",headers:{"content-type":"application/json",apikey:key,authorization:auth},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
  return {ok:r.ok,status:r.status,body:await r.json().catch(()=>null)};
};
const known=new Set(["auth_required","banned","deactivated","minor_restricted","rate_limited","not_allowed","forbidden","room_full","stage_full","game_started","need_players","not_your_turn","bad_move","bad_input","phone_number","too_many_links","stale_voice"]);
Deno.serve(async req=>{
  const origin=req.headers.get("origin");
  if(origin&&origin!==ORIGIN)return fail("forbidden",403);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return fail("method",405);
  const token=req.headers.get("authorization");
  if(!token||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)||token.length>8192)return fail("auth_required",401);
  try{
    const raw=await req.text();if(raw.length>24000)return fail("bad_input",413);
    const body=JSON.parse(raw);
    if(!body||typeof body.action!=="string"||!actions.has(body.action)||!body.args||typeof body.args!=="object"||Array.isArray(body.args))return fail("bad_input");
    // me_get checks the actual session and ban status; do not decode unverified JWTs or trust the browser.
    const [me,blocks]=await Promise.all([reqJson(ORIGINAL+"/rest/v1/rpc/me_get",token,ORIGINAL_PUBLIC,{}),reqJson(ORIGINAL+"/rest/v1/rpc/list_blocks",token,ORIGINAL_PUBLIC,{})]);
    if(!me.ok){const m=me.body?.message??me.body?.error;if(m==="banned")return fail("banned",403);if(m==="deactivated")return fail("deactivated",403);if(me.status===401||m==="auth_required"||/jwt/i.test(String(m)))return fail("auth_required",401);return fail("identity_unavailable",503)}
    const p=me.body;
    if(!p||typeof p.id!=="string"||!uuid.test(p.id)||p.minor!==false)return fail("minor_restricted",403);
    if(!blocks.ok||!Array.isArray(blocks.body))return fail("identity_unavailable",503);
    const list=blocks.body.map((m:unknown)=>(m as {id?:unknown})?.id).filter((v:unknown):v is string=>typeof v==="string"&&uuid.test(v));
    if(list.length>5000)return fail("identity_unavailable",503);
    // Explicit allowlist: no settings, phone, recovery info, tokens, private messages or gender.
    const user={id:p.id,minor:false,name:p.name,username:p.username,avatar:p.avatar,frame:p.frame,level:p.level,staff:p.staff===true,premium:p.premium===true,verified:p.verified===true};
    if(!endpoint||!service)return fail("bridge_unavailable",503);
    const r=await reqJson(endpoint+"/rest/v1/rpc/tents_bridge_dispatch","Bearer "+service,service,{p_user:user,p_blocks:list,p_action:body.action,p_args:body.args});
    if(!r.ok){const m=r.body?.message??"";return fail(known.has(m)?m:"server",m==="auth_required"?401:m==="rate_limited"?429:m==="server"?503:400)}
    if(r.body?.bridge_error){const m=r.body.bridge_error;return fail(known.has(m)?m:'server',m==='auth_required'?401:m==='rate_limited'?429:400)}
    return output(r.body);
  }catch(e){return fail(e instanceof SyntaxError?"bad_input":"bridge_unavailable",e instanceof SyntaxError?400:503)}
});
