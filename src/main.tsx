import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { boot, onSignOut } from './lib/api';
import { applyPrefs } from './lib/store';

history.scrollRestoration = 'manual';
applyPrefs({});
void boot();
// drafts are private: they do not outlive the session on a shared phone
onSignOut(() => { try { Object.keys(localStorage).filter((k) => k.startsWith('mj_draft_')).forEach((k) => localStorage.removeItem(k)); } catch { /* private mode */ } });
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'));
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
