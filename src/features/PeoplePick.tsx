import { useQuery } from '@tanstack/react-query';
import { Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { rpc } from '@/lib/api';
import { useDebounced } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';
import type { Mini } from '@/lib/types';
import { Avatar } from '@/ui/Art';
import { Button, Empty, Field, RowSkeleton, Sheet } from '@/ui/kit';
import { Name } from '@/ui/Name';
export function PeoplePick({ open, onClose, title, action, onDone, single, withTitle }: { open: boolean; onClose: () => void; title: string; action?: string; single?: boolean; withTitle?: boolean; onDone: (u: Mini[], title: string) => Promise<unknown> | void }) {
  const { t } = useT(); const me = useStore((s) => s.me)!; const [text, setText] = useState(''); const q = useDebounced(text.trim()); const [sel, setSel] = useState<Mini[]>([]); const [name, setName] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setSel([]); setText(''); setName(''); } }, [open]);
  const r = useQuery({ queryKey: ['pick', q], enabled: open, queryFn: () => (q.length > 1 ? rpc<Mini[]>('search_people', { p_q: q }) : rpc<Mini[]>('list_follows', { p_username: me.username, p_kind: 'following' })) });
  const done = async (u: Mini[]) => { setBusy(true); try { await onDone(u, name); } finally { setBusy(false); } };
  return (
    <Sheet open={open} onClose={onClose} title={title} footer={!single && <Button className="w-full" busy={busy} disabled={!sel.length || (withTitle && name.trim().length < 2)} onClick={() => done(sel)}>{action}{sel.length > 1 && ` (${sel.length})`}</Button>}>
      {withTitle && <div className="mb-4"><Field label={t('اسم المحادثة', 'Nom de la conversation')} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></div>}
      <label className="flex h-10 items-center gap-2.5 rounded-full bg-surface px-4"><Search size={17} className="text-muted" /><input value={text} onChange={(e) => setText(e.target.value)} placeholder={t('الاسم أو المعرف', 'Nom ou identifiant')} aria-label={t('ابحث عن شخص', 'Chercher quelqu’un')} className="min-w-0 flex-1 bg-transparent" /></label>
      {!!sel.length && <div className="mt-3 flex flex-wrap gap-2">{sel.map((u) => <button key={u.id} type="button" onClick={() => setSel(sel.filter((x) => x.id !== u.id))} className="flex h-8 items-center gap-1.5 rounded-full bg-soft pe-2.5 ps-1 text-sm text-brand-ink"><Avatar u={u} size={24} />{u.name}<X size={14} /></button>)}</div>}
      <div className="-mx-2 mt-2 min-h-56">{r.isPending ? <RowSkeleton n={4} /> : r.data?.length ? r.data.map((u) => { const on = sel.some((x) => x.id === u.id); return <button key={u.id} type="button" disabled={busy} aria-pressed={on} onClick={() => (single ? done([u]) : setSel(on ? sel.filter((x) => x.id !== u.id) : [...sel, u]))} className="tap flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start hover:bg-surface"><Avatar u={u} /><span className="min-w-0 flex-1"><Name u={u} className="leading-5" /><bdi className="block text-[13px] leading-5 text-muted">@{u.username}</bdi></span>{!single && <span className={`size-5 rounded-full border-2 ${on ? 'border-brand bg-brand' : 'border-muted/50'}`} />}</button>; }) : <Empty title={q ? t('لا أحد بهذا الاسم', 'Personne à ce nom') : t('ابحث عن شخص بالاسم أو المعرف', 'Cherchez par nom ou identifiant')} />}</div>
    </Sheet>
  );
}
