import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import Install, { standalone, restoreSharedRoute } from './pages/Install';
import { applyPrefs } from './lib/store';
import { boot, onSignOut } from './lib/api';

history.scrollRestoration = 'manual';
applyPrefs({});
const root = createRoot(document.getElementById('root')!);
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined), { once: true });
}
if (standalone()) {
  restoreSharedRoute();
  root.render(<div className="launch-screen"><img src="/icon-192.png" width="72" height="72" alt="مجهول"/><span role="status">{document.documentElement.lang === 'fr' ? 'Chargement…' : 'جارٍ التحميل…'}</span></div>);
  void import('./App').then(({default: App}) => {
    onSignOut(() => { try { Object.keys(localStorage).filter((k) => k.startsWith('mj_draft_')).forEach((k) => localStorage.removeItem(k)); } catch { /* private mode */ } });
    void boot();
    root.render(<StrictMode><App /></StrictMode>);
  }).catch(() => root.render(<div className="launch-screen"><img src="/icon-192.png" width="72" height="72" alt="مجهول"/><p>{document.documentElement.lang === 'fr'?'Connexion indisponible':'تعذّر تحميل التطبيق'}</p><button className="btn btn-solid h-12 px-6" onClick={() => location.reload()}>{document.documentElement.lang === 'fr'?'Réessayer':'إعادة المحاولة'}</button></div>));
} else {
  root.render(<StrictMode><Install /></StrictMode>);
  // Display mode changes are authoritative; an appinstalled event alone does not unlock the browser.
  matchMedia('(display-mode: standalone)').addEventListener('change', (event) => { if (event.matches) location.reload(); });
}
