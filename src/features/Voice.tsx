import { Mic, Pause, Play, SendHorizontal, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { chatFile } from '@/lib/api';
import { errorText, useT } from '@/lib/i18n';
import { toast } from '@/lib/store';
import { IconBtn } from '@/ui/kit';
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export function VoiceNote({ path, secs, mine, seed }: { path: string; secs: number; mine: boolean; seed: number }) {
  const { t } = useT(); const a = useRef<HTMLAudioElement | null>(null); const [on, setOn] = useState(false); const [p, setP] = useState(0); const [busy, setBusy] = useState(false);
  useEffect(() => () => { a.current?.pause(); }, []);
  const play = async () => {
    if (on) { a.current?.pause(); return; }
    try {
      if (!a.current) { setBusy(true); const x = new Audio(await chatFile(path)); x.ontimeupdate = () => setP(x.currentTime); x.onplay = () => setOn(true); x.onpause = () => setOn(false); x.onended = () => { setOn(false); setP(0); x.currentTime = 0; }; a.current = x; }
      document.querySelectorAll('audio').forEach((x) => x.pause()); await a.current.play();
    } catch (e) { toast(errorText(e), 'error'); } finally { setBusy(false); }
  };
  return <div className="flex w-56 max-w-full items-center gap-2.5" dir="ltr"><button type="button" disabled={busy} onClick={play} aria-label={on ? t('إيقاف', 'Pause') : t('تشغيل الرسالة الصوتية', 'Écouter')} className={`tap flex size-9 shrink-0 items-center justify-center rounded-full ${mine ? 'bg-on-brand text-brand' : 'bg-brand text-on-brand'}`}>{on ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" className="ms-0.5" />}</button><div className="flex h-7 flex-1 items-center gap-[2px]" aria-hidden>{Array.from({ length: 26 }, (_, i) => <span key={i} className="flex-1 rounded-full bg-current" style={{ height: `${22 + ((seed * 31 + i * i * 17 + i * 53) % 78)}%`, opacity: p && i / 26 <= p / secs ? 1 : 0.38 }} />)}</div><span className="w-8 text-xs tabular-nums opacity-80">{mmss(on || p ? p : secs)}</span></div>;
}
export function Recorder({ onSend, active, setActive }: { onSend: (b: Blob, secs: number) => void; active: boolean; setActive: (v: boolean) => void }) {
  const { t } = useT(); const rec = useRef<MediaRecorder | null>(null); const chunks = useRef<Blob[]>([]); const t0 = useRef(0); const keep = useRef(false); const [s, setS] = useState(0);
  const start = async () => {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true }); const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((x) => MediaRecorder.isTypeSupported(x));
      const r = new MediaRecorder(st, { mimeType: type, audioBitsPerSecond: 32_000 }); chunks.current = []; keep.current = false;
      r.ondataavailable = (e) => chunks.current.push(e.data); r.onstop = () => { st.getTracks().forEach((x) => x.stop()); const d = Math.round((Date.now() - t0.current) / 1000); if (keep.current && d > 0) onSend(new Blob(chunks.current, { type: r.mimeType }), d); setActive(false); setS(0); };
      r.start(); rec.current = r; t0.current = Date.now(); setActive(true);
    } catch { toast(errorText(new Error('microphone')), 'error'); }
  };
  const stop = (k: boolean) => { keep.current = k; rec.current?.stop(); };
  useEffect(() => { if (!active) return; const i = setInterval(() => { const d = (Date.now() - t0.current) / 1000; setS(d); if (d >= 180) stop(true); }, 250); return () => clearInterval(i); }, [active]);
  useEffect(() => () => { if (rec.current?.state === 'recording') { keep.current = false; rec.current.stop(); } }, []);
  if (!active) return <IconBtn label={t('تسجيل رسالة صوتية', 'Enregistrer un vocal')} onClick={start} className="text-brand-ink"><Mic size={22} /></IconBtn>;
  return <div className="flex h-11 flex-1 items-center gap-2"><IconBtn label={t('إلغاء التسجيل', 'Annuler')} onClick={() => stop(false)} className="text-danger"><Trash2 size={20} /></IconBtn><span className="size-2.5 rounded-full bg-henna" style={{ animation: 'pulse 1s infinite' }} /><span className="tabular-nums" role="timer">{mmss(s)}</span><span className="flex-1 truncate text-sm text-muted">{t('جارٍ التسجيل', 'Enregistrement')}</span><IconBtn label={t('إرسال', 'Envoyer')} onClick={() => stop(true)} className="bg-brand text-on-brand hover:bg-brand"><SendHorizontal size={18} className="flip" /></IconBtn></div>;
}
