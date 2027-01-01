import { useEffect, useRef, useState } from 'react';
import { rpc } from './api';
type Signal={id:number;sender:string;payload:{type:'offer'|'answer'|'ice';sdp?:string;candidate?:RTCIceCandidateInit}};
type Peer={pc:RTCPeerConnection;audio:HTMLAudioElement;ice:RTCIceCandidateInit[];sender:RTCRtpSender};
/** Voice is direct WebRTC, opt-in and muted at first. No media goes through the database. */
export function useTentVoice(room:string,me:string,members:string[],active:boolean){
  const peers=useRef(new Map<string,Peer>());const mic=useRef<MediaStream|null>(null);const m=useRef(members);m.current=members;
  const activeRef=useRef(active);activeRef.current=active;const toggling=useRef(false);const [muted,setMuted]=useState(true);const [error,setError]=useState(false);const [connected,setConnected]=useState(0);
  const send=(to:string,payload:Signal['payload'])=>rpc('tent_signal',{p_room:room,p_to:to,p_payload:payload});
  useEffect(()=>{
    if(!active||!room||!me)return;activeRef.current=true;
    let live=true;let cursor=0;let pending=false;
    const count=()=>{if(live)setConnected([...peers.current.values()].filter(p=>p.pc.connectionState==='connected').length)};
    const close=(id:string)=>{const p=peers.current.get(id);if(!p)return;p.pc.close();p.audio.pause();p.audio.srcObject=null;peers.current.delete(id);count()};
    const ensure=async(id:string,offer=false)=>{
      let p=peers.current.get(id);if(p)return p;
      const pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]}); // STUN discovery only; no paid TURN relay
      const audio=new Audio();audio.autoplay=true;
      const tr=pc.addTransceiver('audio',{direction:'sendrecv'});
      p={pc,audio,ice:[],sender:tr.sender};peers.current.set(id,p);
      if(mic.current)await tr.sender.replaceTrack(mic.current.getAudioTracks()[0]??null);
      pc.ontrack=e=>{audio.srcObject=e.streams[0]??new MediaStream([e.track]);void audio.play().catch(()=>{if(live)setError(true)})};
      pc.onicecandidate=e=>{if(live&&e.candidate)void send(id,{type:'ice',candidate:e.candidate.toJSON()}).catch(()=>setError(true))};
      pc.onconnectionstatechange=()=>{count();if(pc.connectionState==='failed'&&live)setError(true)};
      if(offer){const o=await pc.createOffer();await pc.setLocalDescription(o);await send(id,{type:'offer',sdp:o.sdp})}
      return p;
    };
    const tick=async()=>{if(!live||pending)return;pending=true;
      try{
        for(const id of peers.current.keys())if(!m.current.includes(id))close(id);
        // Stable offerer avoids glare; signals arriving before the SDP are queued.
        for(const id of m.current)if(id!==me&&me<id&&!peers.current.has(id))await ensure(id,true);
        for(const s of await rpc<Signal[]>('tent_signals',{p_room:room,p_after:cursor})){
          if(!live)return;cursor=Math.max(cursor,s.id);
          if(!m.current.includes(s.sender))continue;
          const p=await ensure(s.sender);const data=s.payload;
          if(data.type==='offer'&&data.sdp){await p.pc.setRemoteDescription({type:'offer',sdp:data.sdp});const a=await p.pc.createAnswer();await p.pc.setLocalDescription(a);await send(s.sender,{type:'answer',sdp:a.sdp})}
          else if(data.type==='answer'&&data.sdp&&p.pc.signalingState==='have-local-offer')await p.pc.setRemoteDescription({type:'answer',sdp:data.sdp});
          else if(data.type==='ice'&&data.candidate)p.ice.push(data.candidate);
          if(p.pc.remoteDescription)while(p.ice.length)await p.pc.addIceCandidate(p.ice.shift()!);
        }
      }catch{if(live)setError(true)}finally{pending=false}
    };
    void tick();const interval=setInterval(tick,1800);
    return()=>{live=false;activeRef.current=false;clearInterval(interval);for(const id of peers.current.keys())close(id);mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;setMuted(true);setConnected(0)};
  },[room,me,active]);
  async function toggle(){
    if(!active||toggling.current)return;toggling.current=true;
    try{if(!muted){mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;for(const p of peers.current.values())await p.sender.replaceTrack(null);setMuted(true);await rpc('tent_mute',{p_room:room,p_muted:true}).catch(()=>{});return}
    try{const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false});if(!activeRef.current){stream.getTracks().forEach(t=>t.stop());return}mic.current=stream;
      for(const p of peers.current.values())await p.sender.replaceTrack(stream.getAudioTracks()[0]??null);
      await rpc('tent_mute',{p_room:room,p_muted:false});setMuted(false);setError(false);
    }catch{mic.current?.getTracks().forEach(t=>t.stop());mic.current=null;setError(true)}
    }finally{toggling.current=false}
  }
  return {muted,toggle,error,connected};
}
