import { create } from 'zustand';
import type { GroupRef, Lang, Me, Post, PostKind } from './types';

type Theme = 'light' | 'dark' | 'system';
export interface Toast { id: number; text: string; tone: 'info' | 'error'; action?: { label: string; run: () => void } }
export interface ComposerSeed { kind?: PostKind; group?: GroupRef; ask?: { id: number; body: string }; question?: { id: number; ar: string; fr: string }; edit?: Post; anon?: boolean }

interface State {
  status: 'boot' | 'guest' | 'in' | 'banned';
  me: Me | null;
  lang: Lang; theme: Theme; online: boolean;
  toasts: Toast[];
  composer: ComposerSeed | null;
  report: { type: string; id: string; name?: string } | null;
  set: (p: Partial<State>) => void;
}
const saved = (() => { try { return JSON.parse(localStorage.getItem('mj_prefs') ?? '{}') as { lang?: Lang; theme?: Theme; v?: number }; } catch { return {}; } })();
export const useStore = create<State>((set) => ({
  status: 'boot', me: null,
  lang: saved.lang ?? (/^fr/i.test(navigator.language) ? 'fr' : 'ar'), theme: saved.v === 2 && ['light','dark','system'].includes(saved.theme ?? '') ? saved.theme! : 'system', online: navigator.onLine,
  toasts: [], composer: null, report: null,
  set,
}));

export function applyPrefs(p: { lang?: Lang; theme?: Theme }) {
  useStore.setState(p);
  const { lang, theme } = useStore.getState();
  try { localStorage.setItem('mj_prefs', JSON.stringify({ lang, theme, v: 2 })); } catch { /* private mode */ }
  const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  const h = document.documentElement;
  h.classList.toggle('dark', dark); h.classList.toggle('light', !dark); h.lang = lang; h.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelector<HTMLMetaElement>('meta[name=theme-color]')!.content = dark ? '#0D1117' : '#F7F9FA';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyPrefs({}));
addEventListener('online', () => useStore.setState({ online: true }));
addEventListener('offline', () => useStore.setState({ online: false }));

let n = 0;
export function toast(text: string, tone: Toast['tone'] = 'info', action?: Toast['action']) {
  const id = ++n;
  useStore.setState((s) => ({ toasts: [...s.toasts.slice(-1), { id, text, tone, action }] }));
  setTimeout(() => useStore.setState((s) => ({ toasts: s.toasts.filter((x) => x.id !== id) })), action ? 6000 : 3500);
}
