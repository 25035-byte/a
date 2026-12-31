import { RealtimeClient, type RealtimeChannel } from '@supabase/realtime-js';
import { useEffect, useRef } from 'react';
import { BASE, KEY, getToken, onSignOut } from './api';

let client: RealtimeClient | null = null;
function rt() {
  // reconnects by itself with back-off; accessToken is asked again at every (re)connection
  client ??= new RealtimeClient(`${BASE.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: KEY }, accessToken: getToken });
  return client;
}
onSignOut(() => { client?.disconnect(); client = null; });

type Handlers = Record<string, (payload: never) => void>;
/** Subscribes to a private topic. onJoin also runs after every reconnection, to catch up on what was missed. */
export function useTopic(topic: string | null, handlers: Handlers, onJoin?: () => void) {
  const h = useRef(handlers); h.current = handlers;
  const j = useRef(onJoin); j.current = onJoin;
  const ch = useRef<RealtimeChannel | null>(null);
  useEffect(() => {
    if (!topic) return;
    const c = rt().channel(topic, { config: { private: true, broadcast: { self: false } } });
    for (const event of Object.keys(h.current)) c.on('broadcast', { event }, (m) => h.current[event]?.(m.payload as never));
    let live = true;
    rt().setAuth().then(() => { if (live) c.subscribe((s) => { if (s === 'SUBSCRIBED') j.current?.(); }); });
    ch.current = c;
    return () => { live = false; ch.current = null; client?.removeChannel(c); };
  }, [topic]);
  return ch;
}
