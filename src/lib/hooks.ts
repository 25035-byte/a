import { QueryClient, useInfiniteQuery, useQuery, type InfiniteData } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { onSignOut, rpc } from './api';
import { errorText } from './i18n';
import { toast, useStore } from './store';
import type { Badges, Page, Post } from './types';

export const qc = new QueryClient({
  defaultOptions: { queries: { staleTime: 45_000, gcTime: 10 * 60_000, refetchOnWindowFocus: false, retry: (n, e) => n < 2 && e.message === 'network' } },
});
onSignOut(() => qc.clear());

export const useFeed = (mode: string, ref?: string | number, q?: string, enabled = true) =>
  useInfiniteQuery({
    queryKey: ['feed', mode, ref ?? '', q ?? ''], enabled,
    queryFn: ({ pageParam }) => rpc<Page>('feed', { p: { mode, ref, q, cursor: pageParam } }),
    initialPageParam: null as Page['next'], getNextPageParam: (l) => l.next ?? undefined,
  });
export const useBadges = () => {
  const on = useStore((s) => s.status === 'in');
  return useQuery({ queryKey: ['badges'], queryFn: () => rpc<Badges>('badges'), enabled: on, refetchInterval: 120_000, refetchOnWindowFocus: true }).data;
};

type Pages = InfiniteData<Page>;
/** Applies a change to a post everywhere it is cached. Returning null removes it. */
export function patchPost(id: number, f: (p: Post) => Post | null) {
  const list = (a: Post[]) => a.flatMap((p) => (p.id === id ? (f(p) ?? []) : p));
  qc.setQueriesData<Pages>({ queryKey: ['feed'] }, (d) => d && { ...d, pages: d.pages.map((p) => ({ ...p, items: list(p.items) })) });
  qc.setQueriesData<Post[]>({ queryKey: ['pinned'] }, (d) => d && list(d));
  qc.setQueryData<Post>(['post', id], (p) => (p ? (f(p) ?? undefined) : p));
}
/** Optimistic toggle: the screen changes at once and rolls back if the server refuses. */
export async function toggle(post: Post, key: 'liked' | 'reposted' | 'saved') {
  const on = !post[key];
  const cnt = ({ liked: 'likes', reposted: 'reposts', saved: null } as const)[key];
  const apply = (v: boolean) => patchPost(post.id, (p) => (p[key] === v ? p : { ...p, [key]: v, ...(cnt ? { [cnt]: Math.max(0, p[cnt] + (v ? 1 : -1)) } : {}) }));
  apply(on);
  try { await rpc({ liked: 'like_post', reposted: 'repost', saved: 'save_post' }[key], { p_id: post.id, p_on: on }); }
  catch (e) { apply(!on); toast(errorText(e), 'error'); }
}
/** Runs an action, shows its error as a toast, reports whether it succeeded. */
export function useAct() {
  const [busy, setBusy] = useState(false);
  const run = async (f: () => Promise<unknown>, done?: string) => {
    if (busy) return false;
    setBusy(true);
    try { await f(); if (done) toast(done); return true; } catch (e) { toast(errorText(e), 'error'); return false; } finally { setBusy(false); }
  };
  return { busy, run };
}
export function useDebounced<V>(v: V, ms = 300) {
  const [d, set] = useState(v);
  useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
export function useInView(cb: () => void, on: boolean) {
  const ref = useRef<HTMLDivElement>(null); const f = useRef(cb); f.current = cb;
  useEffect(() => {
    if (!on || !ref.current) return;
    const o = new IntersectionObserver((e) => e[0].isIntersecting && f.current(), { rootMargin: '900px' });
    o.observe(ref.current); return () => o.disconnect();
  }, [on]);
  return ref;
}
export function useTick(ms: number) { const [, s] = useState(0); useEffect(() => { const i = setInterval(() => s((n) => n + 1), ms); return () => clearInterval(i); }, [ms]); }
export async function copy(text: string, done: string) { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast(text); } }
export async function share(url: string, title: string, done: string) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ url, title }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  await copy(url, done);
}
