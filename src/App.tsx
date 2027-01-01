import { QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { Component, Suspense, lazy, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { ReportSheet } from '@/features/ReportSheet';
import { qc } from '@/lib/hooks';
import { tr, useT } from '@/lib/i18n';
import { nav } from '@/lib/nav';
import { useStore } from '@/lib/store';
import { Mark } from '@/ui/Art';
import { Button, Empty, PostSkeleton, Toasts } from '@/ui/kit';

const L = <K extends string>(f: () => Promise<Record<K, React.ComponentType>>, k: K) => lazy(async () => ({ default: (await f())[k] }));
const auth = () => import('@/pages/Auth'), explore = () => import('@/pages/Explore');
const Welcome = L(auth, 'Welcome'), Login = L(auth, 'Login'), Register = L(auth, 'Register'), Recover = L(auth, 'Recover'), LegacyRecover = L(auth, 'LegacyRecover'), Banned = L(auth, 'Banned');
const Shell = lazy(() => import('@/features/Shell').then((m) => ({ default: m.Shell }))), Home = lazy(() => import('@/pages/Home'));
const Explore = lazy(explore), TagPage = L(explore, 'TagPage'), Confessions = L(explore, 'Confessions'), Today = L(explore, 'Today');
const PostPage = lazy(() => import('@/pages/PostPage')), Groups = lazy(() => import('@/pages/Groups')), GroupPage = lazy(() => import('@/pages/GroupPage')), JoinPage = L(() => import('@/pages/GroupPage'), 'JoinPage');
const Messages = lazy(() => import('@/pages/Messages')), Profile = lazy(() => import('@/pages/Profile')), Notifications = lazy(() => import('@/pages/Notifications')), Inbox = lazy(() => import('@/pages/InboxPage')), Ask = lazy(() => import('@/pages/AskPage'));
const Games = lazy(() => import('@/pages/Games'));
const Tents = lazy(() => import('@/pages/Tents')), TentRoom = L(() => import('@/pages/Tents'), 'TentRoom');
const Settings = lazy(() => import('@/pages/Settings')), Admin = lazy(() => import('@/pages/Admin')), Legal = lazy(() => import('@/pages/Legal'));
// Composer is preloaded as part of the app so the first tap does not wait for a chunk.
import { Composer } from '@/features/Composer';

// A page keeps its scroll position when you come back to it
const pos = new Map<string, number>();
function Bridge() {
  const go = useNavigate(); const l = useLocation(); const type = useNavigationType(); const { lang } = useT(); nav.go = go;
  useLayoutEffect(() => { const y = type === 'POP' ? (pos.get(l.key) ?? 0) : 0; if (type !== 'REPLACE') { scrollTo(0, y); if (y) { const i = setInterval(() => scrollTo(0, y), 40); setTimeout(() => clearInterval(i), 240); } } const s = () => pos.set(l.key, scrollY); addEventListener('scroll', s, { passive: true }); return () => removeEventListener('scroll', s); }, [l.key, type]);
  useEffect(() => { document.title = tr('مجهول', 'Majhoul'); }, [lang]);
  return null;
}
class Guard extends Component<{ children: ReactNode; path: string }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: Error) { // a page chunk from an older version is gone after a deployment: reload once
    if (/dynamically imported|module script|Importing/i.test(e.message) && !sessionStorage.getItem('mj_re')) { sessionStorage.setItem('mj_re', '1'); location.reload(); }
  }
  componentDidUpdate(p: { path: string }) { if (p.path !== this.props.path && this.state.bad) this.setState({ bad: false }); }
  render() { return this.state.bad ? <Empty title={tr('تعذر عرض هذه الصفحة', 'Impossible d’afficher cette page')} text={tr('أعد التحميل. إن تكرر الأمر فتحقق من اتصالك.', 'Rechargez la page. Vérifiez votre connexion si cela persiste.')}><Button size="sm" onClick={() => location.reload()}>{tr('إعادة التحميل', 'Recharger')}</Button></Empty> : this.props.children; }
}
function Pages() {
  const status = useStore((s) => s.status); const online=useStore(s=>s.online); const {t}=useT(); const composer = useStore((s) => !!s.composer); const l = useLocation();
  const open = /^\/(ask|legal|login|register|recover)\b/.test(l.pathname);
  if (status === 'boot' && !open) return <div className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center"><Mark size={56}/>{!online?<><p className="font-semibold">{t('أنت غير متصل بالإنترنت','Vous êtes hors ligne')}</p><p className="text-sm text-muted">{t('سنستعيد جلستك عند عودة الاتصال.','Nous restaurerons votre session au retour de la connexion.')}</p><Button v="line" onClick={()=>location.reload()}>{t('إعادة المحاولة','Réessayer')}</Button></>:<span role="status" className="text-muted">{t('جارٍ التحميل…','Chargement…')}</span>}</div>;
  if (status === 'banned') return <Suspense><Banned /></Suspense>;
  const guest = status !== 'in'; const need = <Navigate to={`/login?next=${encodeURIComponent(l.pathname + l.search)}`} replace />; const p = (e: ReactNode) => (guest ? need : e);
  return (
    <Guard path={l.pathname}><Suspense fallback={<div className="mx-auto max-w-[620px]"><PostSkeleton /></div>}>
      <Routes>
        <Route path="/ask/:username" element={<Ask />} /><Route path="/legal/:doc" element={<Legal />} />
        {guest ? <><Route path="/" element={<Welcome />} /><Route path="/login" element={<Login />} /><Route path="/register" element={<Register />} /><Route path="/recover" element={<Recover />} /><Route path="/recover/legacy" element={<LegacyRecover />} />
          <Route path="/post/:id" element={<div className="mx-auto max-w-[620px]"><PostPage /></div>} /><Route path="/u/:username" element={<div className="mx-auto max-w-[620px]"><Profile /></div>} /></> : null}
        <Route element={p(<Suspense fallback={<PostSkeleton />}><Shell /></Suspense>)}>
          <Route path="/" element={<Home />} /><Route path="/explore" element={<Explore />} /><Route path="/tag/:tag" element={<TagPage />} /><Route path="/confessions" element={<Confessions />} /><Route path="/today" element={<Today />} /><Route path="/question" element={<Navigate to="/" replace />} />
          <Route path="/post/:id" element={<PostPage />} /><Route path="/groups" element={<Groups />} /><Route path="/g/:slug" element={<GroupPage />} /><Route path="/join/:code" element={<JoinPage />} />
          <Route path="/messages" element={<Messages />} /><Route path="/messages/:id" element={<Messages />} /><Route path="/u/:username" element={<Profile />} /><Route path="/notifications" element={<Notifications />} /><Route path="/inbox" element={<Inbox />} />
          <Route path="/games" element={<Games />} /><Route path="/tents" element={<Tents />} /><Route path="/tents/:id" element={<TentRoom />} /><Route path="/settings" element={<Settings />} /><Route path="/settings/:page" element={<Settings />} /><Route path="/admin" element={<Admin />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes></Suspense>
      {!guest && composer && <Suspense><Composer /></Suspense>}
      {!guest && <ReportSheet />}
    </Guard>
  );
}
export default function App() {
  return <QueryClientProvider client={qc}><MotionConfig reducedMotion="user"><BrowserRouter><Bridge /><Pages /><Toasts /></BrowserRouter></MotionConfig></QueryClientProvider>;
}
