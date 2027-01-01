import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { rpc } from './api';
export type VoiceMember={id:string;online:boolean;slot:number|null;muted:boolean;voice_id?:string|null};
export type VoiceSignal={id:number;sender:string;payload:{type:'offer'|'answer'|'ice';sdp?:string;candidate?:RTCIceCandidateInit;fromSession:string;toSession:string}};
export type VoiceQuality='checking'|'good'|'fair'|'poor'|'offline';
type Peer={pc:RTCPeerConnection;audio:HTMLAudioElement;ice:RTCIceCandidateInit[];sender:RTCRtpSender|null;session:string;direction:RTCRtpTransceiverDirection;started:number;lastOffer:number;retryAt:number;attempts:number;downSince:number;sentDescription:boolean;bitrate:number;lastPackets:number;lastLost:number};
type Data=Omit<VoiceSignal['payload'],'fromSession'|'toSession'>;
const wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
const connected=(p:Peer)=>p.pc.connectionState==='connected'||p.pc.iceConnectionState==='connected'||p.pc.iceConnectionState==='completed';
const transient=(e:unknown)=>/network|bridge_unavailable|identity_unavailable|rate_limited|server|timeout/i.test(String(e));
const network=()=> (navigator as Navigator&{connection?:EventTarget&{effectiveType?:string;saveData?:boolean;downlink?:number}}).connection;
/** Cap voice payload, not protocol overhead. Conserve uplink as fan-out or loss increases. */
export function voiceBitrate(peers:number,quality:VoiceQuality,effectiveType?:string,saveData=false){
  if(saveData||quality==='poor'||effectiveType==='2g'||effectiveType==='slow-2g')return 14000;
  if(peers>=20||effectiveType==='3g'||quality==='fair')return 18000;
  if(peers>=8)return 24000;
  return 32000;
}
function speechPreferences(tr:RTCRtpTransceiver){
  try{const codecs=RTCRtpReceiver.getCapabilities?.('audio')?.codecs;if(!codecs||!tr.setCodecPreferences)return;const opus=codecs.filter(x=>x.mimeType.toLowerCase()==='audio/opus');if(opus.length)tr.setCodecPreferences([...opus,...codecs.filter(c=>!opus.includes(c))]);}catch{/* browser default */}
}
/** Keep negotiated codecs, use mono Opus with in-band recovery and silence suppression if available. */
function speechSdp(desc:RTCSessionDescriptionInit):RTCSessionDescriptionInit{
  const sdp=desc.sdp;if(!sdp)return desc;
  const opus=sdp.match(/^a=rtpmap:(\d+) opus\/48000\/2\r?$/im)?.[1];if(!opus)return desc;
  const fmtp=new RegExp('^a=fmtp:'+opus+' ([^\\r\\n]*)','m');
  const current=sdp.match(fmtp)?.[1]?.trim();
  if(current===undefined)return desc;
  const values=new Map(current.split(';').map(x=>{const [k,v]=x.trim().split('=');return [k,v]}));
  for(const [k,v] of [['stereo','0'],['sprop-stereo','0'],['useinbandfec','1'],['usedtx','1']])values.set(k,v);
  return {...desc,sdp:sdp.replace(fmtp,'a=fmtp:'+opus+' '+[...values].map(([k,v])=>v===undefined?k:k+'='+v).join(';'))};
}
async function tune(p:Peer,bitrate:number){
  if(!p.sender||p.direction==='recvonly'||p.bitrate===bitrate)return;
  try{const params=p.sender.getParameters();if(!params.encodings.length)return;for(const e of params.encodings)e.maxBitrate=bitrate;await p.sender.setParameters(params);p.bitrate=bitrate;}catch{/* Retry after negotiation; older WebKit may use negotiated defaults. */}
}
/** Gather a small initial candidate batch in SDP: fewer authenticated calls on mass joins.
 * Late candidates are still trickled so slow mobile ICE gathering isn't cut off. */
async function gather(pc:RTCPeerConnection,ms=1600){
  if(pc.iceGatheringState==='complete')return;
  await new Promise<void>(resolve=>{let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',change);resolve()};const change=()=>{if(pc.iceGatheringState==='complete')finish()};const timer=setTimeout(finish,ms);pc.addEventListener('icegatheringstatechange',change);change()});
}
/** Only opted-in members exchange fresh, session-scoped signals. Audio is never stored. */
export function useTentVoice(room:string,me:string,members:VoiceMember[],signals:VoiceSignal[],session:string|null,cursor:MutableRefObject<number>){
  const peers=useRef(new Map<string,Peer>());const mic=useRef<MediaStream|null>(null);
  const active=useRef(session);active.current=session;const toggling=useRef(false);
  const latest=useRef({members,signals});latest.current={members,signals};
  const [muted,setMuted]=useState(true);const [error,setError]=useState(false);const [connectedCount,setConnected]=useState(0);const [busy,setBusy]=useState(false);
  const [quality,setQuality]=useState<VoiceQuality>('checking');const [playbackBlocked,setPlaybackBlocked]=useState(false);
  const qualityRef=useRef<VoiceQuality>('checking');const processing=useRef<(()=>void)|null>(null);
  const self=members.find(x=>x.id===me&&x.voice_id===session);const expected=self?members.filter(x=>x.online&&x.voice_id&&x.id!==me&&(self.slot!==null||x.slot!==null)).length:0;
  useEffect(()=>{
    if(!session||!room||!me)return;
    active.current=session;let live=true;let running=false;let again=false;let measuring=false;
    setError(false);setConnected(0);setMuted(true);setPlaybackBlocked(false);setQuality('checking');qualityRef.current='checking';
    const count=()=>{if(live)setConnected([...peers.current.values()].filter(connected).length)};
    const close=(id:string)=>{const p=peers.current.get(id);if(!p)return;p.pc.onicecandidate=null;p.pc.onconnectionstatechange=null;p.pc.oniceconnectionstatechange=null;p.pc.close();p.audio.pause();p.audio.srcObject=null;peers.current.delete(id);count()};
    const send=async(id:string,to:string,payload:Data)=>{if(!live)return;for(let i=0;i<2;i++){try{await rpc('tent_signal',{p_room:room,p_to:id,p_payload:{...payload,fromSession:session,toSession:to}});return}catch(e){if(i||!transient(e)||!live)throw e;await wait(350)}}};
    const ensure=async(id:string,remote:VoiceMember,self:VoiceMember)=>{
      const to=remote.voice_id!;const direction:RTCRtpTransceiverDirection=self.slot===null?'recvonly':remote.slot===null?'sendonly':'sendrecv';
      let p=peers.current.get(id);if(p?.session===to&&p.direction===direction&&p.pc.signalingState!=='closed'){p.audio.muted=remote.slot===null||remote.muted;return p}if(p)close(id);
      const pc=new RTCPeerConnection({iceServers:[{urls:['stun:stun.cloudflare.com:3478','stun:stun.l.google.com:19302']}]});
      const audio=new Audio();audio.autoplay=true;audio.muted=remote.slot===null||remote.muted;
      const tr=me<id?pc.addTransceiver('audio',{direction}):null;if(tr)speechPreferences(tr);
      p={pc,audio,ice:[],sender:tr?.sender??null,session:to,direction,started:Date.now(),lastOffer:0,retryAt:0,attempts:0,downSince:0,sentDescription:false,bitrate:0,lastPackets:0,lastLost:0};peers.current.set(id,p);
      const peer=p;
      if(mic.current&&direction!=='recvonly'&&tr)await tr.sender.replaceTrack(mic.current.getAudioTracks()[0]??null);
      pc.ontrack=e=>{if(!live||direction==='sendonly')return;audio.srcObject=e.streams[0]??new MediaStream([e.track]);void audio.play().catch(()=>{if(live)setPlaybackBlocked(true)})};
      pc.onicecandidate=e=>{if(live&&e.candidate&&peer.sentDescription)void send(id,to,{type:'ice',candidate:e.candidate.toJSON()}).catch(()=>{})};
      const state=()=>{count();if(connected(peer)){peer.downSince=0;peer.attempts=0;peer.retryAt=0;}else if(!peer.downSince)peer.downSince=Date.now();if(live)processing.current?.()};
      pc.onconnectionstatechange=state;pc.oniceconnectionstatechange=state;
      return p;
    };
    const localDescription=async(p:Peer,d:RTCSessionDescriptionInit,id:string)=>{
      p.sentDescription=false;
      try{await p.pc.setLocalDescription(speechSdp(d))}catch{await p.pc.setLocalDescription(d)}
      await gather(p.pc);if(!live)return;
      // ICE candidates gathered before this point are already included in localDescription.
      const local=p.pc.localDescription;if(!local?.sdp)throw Error('missing description');
      p.sentDescription=true;await send(id,p.session,{type:local.type as 'offer'|'answer',sdp:local.sdp});
      await tune(p,voiceBitrate(peers.current.size,qualityRef.current,network()?.effectiveType,network()?.saveData));
    };
    const work=async()=>{
      if(!live||!navigator.onLine)return;if(running){again=true;return}running=true;
      try{
        const self=latest.current.members.find(x=>x.id===me&&x.online&&x.voice_id===session);
        const allowed=new Map(self?latest.current.members.filter(x=>x.online&&x.voice_id&&x.id!==me&&(self.slot!==null||x.slot!==null)).map(x=>[x.id,x]):[]);
        if(!self||self.slot===null){if(mic.current){mic.current.getTracks().forEach(t=>t.stop());mic.current=null;setMuted(true)}}
        for(const [id,p] of peers.current)if(allowed.get(id)?.voice_id!==p.session)close(id);
        if(!self)return;
        // Handle incoming signals first; a large audience must not block the answer path.
        for(const s of [...latest.current.signals].sort((a,b)=>a.id-b.id)){
          if(!live)return;if(s.id<=cursor.current)continue;cursor.current=s.id;
          const d=s.payload,remote=allowed.get(s.sender),to=remote?.voice_id;
          if(!remote||!to||d.toSession!==session||d.fromSession!==to)continue;
          try{
            const p=await ensure(s.sender,remote,self);
            if(d.type==='offer'&&d.sdp&&s.sender<me){if(p.pc.signalingState==='have-local-offer')await p.pc.setLocalDescription({type:'rollback'});await p.pc.setRemoteDescription({type:'offer',sdp:d.sdp});const tr=p.pc.getTransceivers().find(x=>x.receiver.track.kind==='audio');if(!tr)throw Error('audio transceiver missing');tr.direction=p.direction;speechPreferences(tr);p.sender=tr.sender;if(mic.current&&p.direction!=='recvonly')await p.sender.replaceTrack(mic.current.getAudioTracks()[0]??null);await localDescription(p,await p.pc.createAnswer(),s.sender)}
            else if(d.type==='answer'&&d.sdp&&p.pc.signalingState==='have-local-offer'){await p.pc.setRemoteDescription({type:'answer',sdp:d.sdp});await tune(p,voiceBitrate(allowed.size,qualityRef.current,network()?.effectiveType,network()?.saveData))}
            else if(d.type==='ice'&&d.candidate)p.ice.push(d.candidate);
            if(p.pc.remoteDescription)while(p.ice.length){const candidate=p.ice.shift()!;try{await p.pc.addIceCandidate(candidate)}catch{/* stale candidate after restart */}}
          }catch{/* individual obsolete signal; deterministic offerer retries */}
        }
        // Four negotiations at a time, so a full audience doesn't burst requests or stall the UI.
        const entries=[...allowed];for(let start=0;start<entries.length&&live;start+=4){
          await Promise.all(entries.slice(start,start+4).map(async([id,remote])=>{try{
            const p=await ensure(id,remote,self);const now=Date.now();
            const should=me<id&&(!p.lastOffer||(!connected(p)&&now>=p.retryAt&&now-p.lastOffer>7000&&(p.pc.connectionState==='failed'||(p.downSince?now-p.downSince>3500:now-p.started>9000))));
            if(should){if(p.pc.signalingState==='have-local-offer')await p.pc.setLocalDescription({type:'rollback'});const restart=!!p.lastOffer;p.lastOffer=now;p.attempts++;p.retryAt=now+Math.min(30000,7000*2**Math.min(p.attempts-1,3));await localDescription(p,await p.pc.createOffer({iceRestart:restart}),id)}
          }catch{/* one peer cannot prevent other peers from connecting */}}))
        }
        if(live){count();setError(allowed.size>0&&[...peers.current.values()].some(p=>Date.now()-p.started>26000&&!connected(p)))}
      }finally{running=false;if(again){again=false;void work()}}
    };
    const measure=async()=>{
      if(!live||measuring)return;measuring=true;
      try{
        let rtt=0,jitter=0,loss=0,measured=0,total=0;
        for(const p of peers.current.values()){
          total++;if(!connected(p))continue;
          try{const stats=await p.pc.getStats();for(const s of stats.values()){
            if(s.type==='candidate-pair'&&s.state==='succeeded'&&s.nominated&&typeof s.currentRoundTripTime==='number'){rtt=Math.max(rtt,s.currentRoundTripTime);measured++}
            if(s.type==='inbound-rtp'&&(s.kind==='audio'||s.mediaType==='audio')){jitter=Math.max(jitter,s.jitter??0);const received=s.packetsReceived??0,lost=s.packetsLost??0,dr=Math.max(0,received-p.lastPackets),dl=Math.max(0,lost-p.lastLost);if(dr+dl>5){loss=Math.max(loss,dl/(dr+dl));measured++}p.lastPackets=received;p.lastLost=lost;}
          }}catch{/* stats unavailable */}
        }
        const q:VoiceQuality=!navigator.onLine?'offline':!measured?'checking':loss>.08||rtt>.65||jitter>.12?'poor':loss>.025||rtt>.3||jitter>.06?'fair':'good';
        if(live){qualityRef.current=q;setQuality(q);const bitrate=voiceBitrate(total,q,network()?.effectiveType,network()?.saveData);await Promise.all([...peers.current.values()].map(p=>tune(p,bitrate)))}
      }finally{measuring=false}
    };
    processing.current=()=>void work();void work();
    const tick=setInterval(()=>{void work()},2000);const statsTick=setInterval(()=>{void measure()},6000);
    const visibility=()=>{if(document.hidden){mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;for(const p of peers.current.values())void p.sender?.replaceTrack(null).catch(()=>{});setMuted(true);void rpc('tent_voice_mute',{p_room:room,p_session:session,p_muted:true}).catch(()=>{})}else{void work();void measure()}};
    const online=()=>{void work();void measure()};const offline=()=>{if(live){qualityRef.current='offline';setQuality('offline')}};
    document.addEventListener('visibilitychange',visibility);window.addEventListener('online',online);window.addEventListener('offline',offline);network()?.addEventListener?.('change',online);
    return()=>{live=false;processing.current=null;clearInterval(tick);clearInterval(statsTick);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('online',online);window.removeEventListener('offline',offline);network()?.removeEventListener?.('change',online);if(active.current===session)active.current=null;for(const id of [...peers.current.keys()])close(id);mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;setMuted(true);setConnected(0);void rpc('tent_voice_disconnect',{p_room:room,p_session:session}).catch(()=>{})};
  },[room,me,session,cursor]);
  useEffect(()=>processing.current?.(),[members,signals]);
  async function toggle(){
    if(!session||toggling.current||!latest.current.members.some(x=>x.id===me&&x.slot!==null&&x.voice_id===session))return;toggling.current=true;setBusy(true);
    try {
      if(!muted){mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;await Promise.all([...peers.current.values()].map(p=>p.sender?.replaceTrack(null).catch(()=>{})));setMuted(true);await rpc('tent_voice_mute',{p_room:room,p_session:session,p_muted:true}).catch(()=>{});return}
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:{ideal:1}},video:false});
      if(active.current!==session||document.hidden||!latest.current.members.some(x=>x.id===me&&x.slot!==null&&x.voice_id===session)){stream.getTracks().forEach(t=>t.stop());return}
      mic.current=stream;const track=stream.getAudioTracks()[0]??null;
      await Promise.all([...peers.current.values()].filter(p=>p.direction!=='recvonly').map(async p=>{await p.sender?.replaceTrack(track).catch(()=>{});await tune(p,voiceBitrate(peers.current.size,qualityRef.current,network()?.effectiveType,network()?.saveData))}));
      await rpc('tent_voice_mute',{p_room:room,p_session:session,p_muted:false});if(active.current===session){setMuted(false);setError(false)}
      track?.addEventListener('ended',()=>{if(mic.current===stream){mic.current=null;setMuted(true);void rpc('tent_voice_mute',{p_room:room,p_session:session,p_muted:true}).catch(()=>{})}},{once:true});
    }catch{mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;setMuted(true);setError(true)}
    finally{toggling.current=false;setBusy(false)}
  }
  const resume=()=>{setPlaybackBlocked(false);for(const p of peers.current.values())if(p.audio.srcObject)void p.audio.play().catch(()=>setPlaybackBlocked(true));processing.current?.()};
  const retry=()=>{for(const p of peers.current.values()){if(!connected(p)){p.retryAt=0;p.lastOffer=Date.now()-12000;p.downSince=Date.now()-6000}}processing.current?.();resume()};
  return {muted,toggle,error,connected:connectedCount,expected,busy,resume,retry,quality,playbackBlocked};
}
