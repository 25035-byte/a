import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { rpc } from './api';
export type VoiceMember={id:string;online:boolean;voice_id?:string|null};
export type VoiceSignal={id:number;sender:string;payload:{type:'offer'|'answer'|'ice';sdp?:string;candidate?:RTCIceCandidateInit;fromSession:string;toSession:string}};
type Peer={pc:RTCPeerConnection;audio:HTMLAudioElement;ice:RTCIceCandidateInit[];sender:RTCRtpSender;session:string;started:number;lastOffer:number};
type Data=Omit<VoiceSignal['payload'],'fromSession'|'toSession'>;
/** Only opted-in members exchange fresh, session-scoped signals. Audio is never stored. */
export function useTentVoice(room:string,me:string,members:VoiceMember[],signals:VoiceSignal[],session:string|null,cursor:MutableRefObject<number>){
  const peers=useRef(new Map<string,Peer>());const mic=useRef<MediaStream|null>(null);
  const active=useRef(session);active.current=session;const toggling=useRef(false);
  const latest=useRef({members,signals});latest.current={members,signals};
  const [muted,setMuted]=useState(true);const [error,setError]=useState(false);const [connected,setConnected]=useState(0);const [busy,setBusy]=useState(false);
  const processing=useRef<(()=>void)|null>(null);
  useEffect(()=>{
    if(!session||!room||!me)return;
    active.current=session;let live=true;let running=false;let again=false;
    setError(false);setConnected(0);setMuted(true);
    const count=()=>{if(live)setConnected([...peers.current.values()].filter(p=>p.pc.connectionState==='connected').length)};
    const close=(id:string)=>{const p=peers.current.get(id);if(!p)return;p.pc.onicecandidate=null;p.pc.onconnectionstatechange=null;p.pc.close();p.audio.pause();p.audio.srcObject=null;peers.current.delete(id);count()};
    const send=async(id:string,to:string,payload:Data)=>{if(!live)return;await rpc('tent_signal',{p_room:room,p_to:id,p_payload:{...payload,fromSession:session,toSession:to}})};
    const ensure=async(id:string,to:string)=>{
      let p=peers.current.get(id);if(p?.session===to)return p;if(p)close(id);
      const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.cloudflare.com:3478'},{urls:'stun:stun.l.google.com:19302'}]});
      const audio=new Audio();audio.autoplay=true;
      const tr=pc.addTransceiver('audio',{direction:'sendrecv'});
      p={pc,audio,ice:[],sender:tr.sender,session:to,started:Date.now(),lastOffer:0};peers.current.set(id,p);
      if(mic.current)await tr.sender.replaceTrack(mic.current.getAudioTracks()[0]??null);
      pc.ontrack=e=>{if(!live)return;audio.srcObject=e.streams[0]??new MediaStream([e.track]);void audio.play().catch(()=>{if(live)setError(true)})};
      pc.onicecandidate=e=>{if(live&&e.candidate)void send(id,to,{type:'ice',candidate:e.candidate.toJSON()}).catch(()=>{})};
      pc.onconnectionstatechange=()=>{count();if(live&&pc.connectionState==='connected')setError(false);if(live&&pc.connectionState==='failed')setError(true)};
      return p;
    };
    const work=async()=>{
      if(!live)return;if(running){again=true;return}running=true;
      try{
        const allowed=new Map(latest.current.members.filter(x=>x.online&&x.voice_id&&x.id!==me).map(x=>[x.id,x.voice_id!]));
        for(const [id,p] of peers.current)if(allowed.get(id)!==p.session)close(id);
        for(const [id,to] of allowed){
          if(!live)return;
          const p=await ensure(id,to);
          if(me<id&&(!p.lastOffer||((p.pc.connectionState==='failed'||p.pc.connectionState==='disconnected'||p.pc.connectionState==='new'||p.pc.connectionState==='connecting')&&Date.now()-p.lastOffer>18000))){
            if(p.pc.signalingState==='have-local-offer')await p.pc.setLocalDescription({type:'rollback'});
            const o=await p.pc.createOffer({iceRestart:!!p.lastOffer});await p.pc.setLocalDescription(o);p.lastOffer=Date.now();if(live)await send(id,to,{type:'offer',sdp:o.sdp});
          }
        }
        for(const s of [...latest.current.signals].sort((a,b)=>a.id-b.id)){
          if(!live)return;if(s.id<=cursor.current)continue;cursor.current=s.id;
          const d=s.payload,to=allowed.get(s.sender);
          if(!to||d.toSession!==session||d.fromSession!==to)continue;
          try{
            const p=await ensure(s.sender,to);
            if(d.type==='offer'&&d.sdp&&s.sender<me){if(p.pc.signalingState==='have-local-offer')await p.pc.setLocalDescription({type:'rollback'});await p.pc.setRemoteDescription({type:'offer',sdp:d.sdp});const a=await p.pc.createAnswer();await p.pc.setLocalDescription(a);await send(s.sender,to,{type:'answer',sdp:a.sdp})}
            else if(d.type==='answer'&&d.sdp&&p.pc.signalingState==='have-local-offer')await p.pc.setRemoteDescription({type:'answer',sdp:d.sdp});
            else if(d.type==='ice'&&d.candidate)p.ice.push(d.candidate);
            if(p.pc.remoteDescription)while(p.ice.length){const candidate=p.ice.shift()!;try{await p.pc.addIceCandidate(candidate)}catch{/* stale candidate after restart */}}
          }catch{/* individual obsolete signal */}
        }
        if(live&&allowed.size>0&&[...peers.current.values()].some(p=>Date.now()-p.started>22000&&p.pc.connectionState!=='connected'))setError(true);
      }catch{if(live)setError(true)}finally{running=false;if(again){again=false;void work()}}
    };
    processing.current=()=>void work();void work();
    const visibility=()=>{if(document.hidden){mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;for(const p of peers.current.values())void p.sender.replaceTrack(null).catch(()=>{});setMuted(true);void rpc('tent_voice_mute',{p_room:room,p_session:session,p_muted:true}).catch(()=>{})}};
    document.addEventListener('visibilitychange',visibility);
    return()=>{live=false;processing.current=null;document.removeEventListener('visibilitychange',visibility);if(active.current===session)active.current=null;for(const id of [...peers.current.keys()])close(id);mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;setMuted(true);setConnected(0);void rpc('tent_voice_disconnect',{p_room:room,p_session:session}).catch(()=>{})};
  },[room,me,session,cursor]);
  useEffect(()=>processing.current?.(),[members,signals]);
  async function toggle(){
    if(!session||toggling.current)return;toggling.current=true;setBusy(true);
    try {
      if(!muted){mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;for(const p of peers.current.values())await p.sender.replaceTrack(null);setMuted(true);await rpc('tent_voice_mute',{p_room:room,p_session:session,p_muted:true}).catch(()=>{});return}
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
      if(active.current!==session||document.hidden){stream.getTracks().forEach(t=>t.stop());return}
      mic.current=stream;
      for(const p of peers.current.values())await p.sender.replaceTrack(stream.getAudioTracks()[0]??null);
      await rpc('tent_voice_mute',{p_room:room,p_session:session,p_muted:false});if(active.current===session){setMuted(false);setError(false)}
    }catch{mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;setMuted(true);setError(true)}
    finally{toggling.current=false;setBusy(false)}
  }
  const resume=()=>{for(const p of peers.current.values())void p.audio.play().catch(()=>{});setError(false)};
  return {muted,toggle,error,connected,busy,resume};
}
