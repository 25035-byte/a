import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { rpc } from '@/lib/api';
import { errorText, useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import { ACCENTS, Avatar, Mark } from '@/ui/Art';
import { Button, Empty, Spinner } from '@/ui/kit';
interface P { username: string; name: string; avatar: string; frame: string; accent: string; bio: string; open: boolean; is_me: boolean }
export default function AskPage() {
  const { username = '' } = useParams(); const { t } = useT(); const guest = useStore((s) => s.status !== 'in'); const q = useQuery({ queryKey: ['ask', username], queryFn: () => rpc<P | null>('ask_profile', { p_username: username }) }); const [text, setText] = useState(''); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const p = q.data;
  const send = async () => { setBusy(true); setErr(''); try { await rpc('ask_send', { p_username: username, p_body: text }); setSent(true); setText(''); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); } };
  return (
    <div className="flex min-h-dvh flex-col text-white" style={{ background: ACCENTS[p?.accent ?? 'nila'] ?? ACCENTS.nila }}>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 py-10">
        {q.isPending ? <div className="flex justify-center"><Spinner size={28} /></div> : !p ? <div className="rounded-3xl bg-bg text-ink"><Empty title={t('الحساب غير متاح', 'Compte indisponible')} /></div> : <>
          <div className="flex flex-col items-center text-center"><Avatar u={p} size={92} /><h1 className="mt-4 text-2xl font-bold leading-9 text-balance">{p.is_me ? t('هذا رابطك كما يراه غيرك', 'Votre lien, vu par les autres') : t(`اسأل ${p.name} ما تشاء`, `Demandez ce que vous voulez à ${p.name}`)}</h1>{p.bio && <p dir="auto" className="mt-1 opacity-90">{p.bio}</p>}</div>
          {sent ? <div className="mt-7 rounded-3xl bg-bg p-6 text-center text-ink"><h2 className="text-lg font-semibold">{t('وصل سؤالك', 'Question envoyée')}</h2><p className="mt-1 text-muted">{t(`إن أجاب ${p.name} فستظهر الإجابة في ملفه.`, `Si ${p.name} répond, ce sera sur son profil.`)}</p><div className="mt-5 flex flex-col gap-2"><Button v="soft" onClick={() => setSent(false)}>{t('سؤال آخر', 'Une autre question')}</Button>{guest && <Link to="/register" className="tap flex h-10 items-center justify-center rounded-full bg-brand text-sm font-semibold text-on-brand">{t('أنشئ صندوقك أنت أيضًا', 'Créer ma propre boîte')}</Link>}</div></div>
            : p.open ? <div className="mt-7 rounded-3xl bg-bg p-4 text-ink"><textarea dir="auto" rows={5} maxLength={400} value={text} disabled={p.is_me} onChange={(e) => setText(e.target.value)} aria-label={t('سؤالك', 'Votre question')} placeholder={t('اكتب سؤالك هنا', 'Écrivez votre question')} className="w-full resize-none bg-transparent px-1 text-lg leading-8" />{err && <p role="alert" className="mb-2 px-1 text-sm text-danger">{err}</p>}<Button className="h-11! w-full" busy={busy} disabled={text.trim().length < 2 || p.is_me} onClick={send}>{t('إرسال دون اسم', 'Envoyer sans nom')}</Button><p className="mt-3 px-1 text-[13px] leading-5 text-muted">{t(`لن يرى ${p.name} من أرسل السؤال. الإساءة والتهديد يُبلَّغ عنهما للإدارة.`, `${p.name} ne verra pas qui écrit. Les menaces et insultes sont signalées à la modération.`)}</p></div>
            : <div className="mt-7 rounded-3xl bg-bg p-6 text-center text-ink">{t('صندوق الصراحة مغلق حاليًا.', 'La boîte à questions est fermée.')}</div>}</>}
      </div>
      <Link to="/" style={{ '--brand': '#fff', '--bg': ACCENTS[p?.accent ?? 'nila'] ?? ACCENTS.nila } as React.CSSProperties} className="flex items-center justify-center gap-2 pb-[max(24px,env(safe-area-inset-bottom))] font-bold"><Mark size={24} />مجهول</Link>
    </div>
  );
}
