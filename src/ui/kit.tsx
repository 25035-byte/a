import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { ArrowRight, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useT } from '@/lib/i18n';
import { useStore } from '@/lib/store';

type V = 'solid' | 'soft' | 'line' | 'ghost' | 'danger';
const look: Record<V, string> = { solid: 'btn btn-solid', soft: 'btn btn-soft', line: 'btn btn-line', ghost: 'tap inline-flex items-center justify-center gap-1.5 rounded-xl font-bold', danger: 'btn btn-danger' };
export function Button({ v = 'solid', size = 'md', busy, className = '', children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { v?: V; size?: 'sm' | 'md'; busy?: boolean }) {
  return (
    <button type="button" {...p} disabled={p.disabled || busy} className={`whitespace-nowrap disabled:opacity-45 ${look[v]} ${size === 'sm' ? 'h-11 px-3.5 text-[14px]' : 'h-11 px-5 text-[15px]'} ${className}`}>
      {busy ? <Spinner size={16} /> : children}
    </button>
  );
}
export function IconBtn({ label, className = '', children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} title={label} {...p} className={`${/\bbg-brand\b/.test(className) ? 'btn btn-solid' : 'tap relative inline-flex shrink-0 items-center justify-center rounded-lg'} size-11 disabled:opacity-40 ${/\btext-/.test(className) ? '' : 'text-ink'} ${/\bbg-/.test(className) ? '' : 'hover:bg-surface'} ${className}`}>{children}</button>;
}
export const Spinner = ({ size = 20 }: { size?: number }) => <span role="status" className="inline-block rounded-full border-2 border-current border-e-transparent" style={{ width: size, height: size, animation: 'spin .7s linear infinite' }} />;
export const Dot = ({ n, className = '' }: { n?: number; className?: string }) => (n ? <span className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-henna px-1 text-[11px] font-semibold leading-none text-white dark:text-[#101014] ${className}`}>{n > 99 ? '99+' : n}</span> : null);

const box = 'native-field w-full rounded-xl border border-line bg-bg px-3.5 text-ink transition-colors focus:border-brand disabled:opacity-60';
export function Field({ label, hint, error, children, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string | null; children?: ReactNode }) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label><div className="relative" dir={p.dir}><input id={id} {...p} aria-invalid={!!error} aria-describedby={error || hint ? id + 'h' : undefined} className={`${box} h-11 ${error ? 'border-danger' : ''} ${p.className ?? ''}`} />{children}</div>{(error || hint) && <p id={id + 'h'} className={`mt-1 text-[13px] leading-5 ${error ? 'text-danger' : 'text-muted'}`}>{error || hint}</p>}</div>;
}
export function Area({ label, hint, max, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: string; max?: number }) {
  const id = useId();
  return <div><label htmlFor={id} className="mb-1.5 flex justify-between text-sm font-medium">{label}{max && <span className="font-normal text-muted">{String(p.value ?? '').length}/{max}</span>}</label><textarea id={id} maxLength={max} {...p} className={`${box} resize-none py-2.5`} />{hint && <p className="mt-1 text-[13px] leading-5 text-muted">{hint}</p>}</div>;
}
export function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 py-3 text-start disabled:opacity-50">
      <span className="min-w-0 flex-1"><span className="block">{label}</span>{hint && <span className="block text-[13px] leading-5 text-muted">{hint}</span>}</span>
      <span className={`flex h-[26px] w-11 shrink-0 items-center rounded-full p-[3px] transition-colors ${on ? 'justify-end bg-brand' : 'justify-start bg-muted/40'}`}><motion.span layout transition={{ duration: 0.15 }} className="size-5 rounded-full bg-white" /></span>
    </button>
  );
}
export function Choice<K extends string>({ value, options, onChange }: { value: K; options: [K, string, string?][]; onChange: (k: K) => void }) {
  return <div role="radiogroup">{options.map(([k, l, h]) => <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className="flex w-full items-center gap-3 py-2.5 text-start"><span className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${value === k ? 'border-brand-ink' : 'border-muted/60'}`}>{value === k && <span className="size-2.5 rounded-full bg-brand-ink" />}</span><span><span className="block">{l}</span>{h && <span className="block text-[13px] leading-5 text-muted">{h}</span>}</span></button>)}</div>;
}
export const Chip = ({ on, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { on?: boolean }) => <button type="button" aria-pressed={on} {...p} className={`tap inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium ${on ? 'border-brand bg-brand text-on-brand' : 'border-line text-muted hover:text-ink'}`}>{children}</button>;

export function Tabs<K extends string>({ tabs, value, onChange, fill }: { tabs: [K, string, number?][]; value: K; onChange: (k: K) => void; fill?: boolean }) {
  const id = useId();
  return (
    <div role="tablist" className="native-tabs no-bar flex overflow-x-auto border-b border-line px-1">
      {tabs.map(([k, l, n]) => (
        <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={`relative flex h-11 items-center justify-center gap-1.5 whitespace-nowrap px-3.5 text-sm ${fill ? 'flex-1' : ''} ${value === k ? 'font-semibold text-ink' : 'text-muted'}`}>
          {l}<Dot n={n} />{value === k && <motion.span layoutId={id} transition={{ duration: 0.2 }} className="absolute inset-x-3 bottom-0 h-[3px] bg-brand" />}
        </button>
      ))}
    </div>
  );
}

let sheetCount=0;
/** Bottom sheet on phones, dialog on larger screens. */
export function Sheet({ open, onClose, title, children, wide, footer, full = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean; footer?: ReactNode; full?: boolean }) {
  const { t } = useT(); const controls=useDragControls(); const ref = useRef<HTMLDivElement>(null); const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null; sheetCount++; document.body.style.overflow = 'hidden';
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && ref.current === [...document.querySelectorAll('[data-sheet] [role=dialog]')].at(-1)) { e.stopPropagation(); close.current(); }
      if (e.key === 'Tab' && ref.current && ref.current === [...document.querySelectorAll('[data-sheet] [role=dialog]')].at(-1)) { const f = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,textarea,select')]; const a = f[0], z = f.at(-1); if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z?.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); } }
    };
    addEventListener('keydown', k); const focusTimer=setTimeout(() => { if (!ref.current?.contains(document.activeElement)) ref.current?.focus(); }, 60);
    return () => { removeEventListener('keydown', k); clearTimeout(focusTimer); sheetCount=Math.max(0,sheetCount-1); if(sheetCount===0)document.body.style.overflow = ''; prev?.focus?.(); };
  }, [open]);
  const desk = matchMedia('(min-width: 768px)').matches;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6" data-sheet>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="absolute inset-0 bg-black/65" onClick={onClose} />
          <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal aria-label={title} initial={full ? false : desk ? { opacity: 0, scale: 0.97 } : { y: '100%' }} animate={desk ? { opacity: 1, scale: 1 } : { y: 0 }} exit={full ? { opacity: 0 } : desk ? { opacity: 0 } : { y: '100%' }} transition={{ duration: full ? 0 : 0.24, ease: [0.2, 0.8, 0.2, 1] }}
            drag={desk || full ? false : 'y'} dragControls={controls} dragListener={false} dragConstraints={{top:0,bottom:0}} dragElastic={{top:0,bottom:0.7}} onDragEnd={(_,info)=>{if(info.offset.y>100||info.velocity.y>650)close.current();}} className={`native-sheet relative flex max-h-[92dvh] w-full flex-col rounded-t-2xl card outline-none md:max-h-[86dvh] md:rounded-xl md:border md:border-line ${wide ? 'md:max-w-xl' : 'md:max-w-md'} ${full ? 'h-dvh max-h-dvh! rounded-none! pt-safe md:h-auto md:max-h-[86dvh]! md:rounded-xl!' : ''}`}>
            <div className="native-sheet-head relative flex h-14 shrink-0 items-center gap-2 ps-5 pe-2"><div onPointerDown={e=>!desk&&!full&&controls.start(e)} className={`absolute inset-x-0 top-0 h-3 touch-none md:hidden ${full ? 'hidden' : ''}`} aria-hidden="true"><span className="mx-auto mt-1 block h-1 w-8 rounded-full bg-muted/40"/></div><h2 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h2><IconBtn label={t('إغلاق', 'Fermer')} onClick={onClose}><X size={20} /></IconBtn></div>
            <div className="native-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
            {footer ? <div className="shrink-0 border-t border-line px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div> : <div className="pb-safe" />}
          </motion.div>
        </div>
      )}
    </AnimatePresence>, document.body);
}
export interface Item { icon: ReactNode; label: string; run: () => void; danger?: boolean }
export function MenuSheet({ open, onClose, title, items }: { open: boolean; onClose: () => void; title: string; items: (Item | false | null | undefined)[] }) {
  return <Sheet open={open} onClose={onClose} title={title}><div className="-mx-2">{items.filter((x): x is Item => !!x).map((i) => <button key={i.label} type="button" onClick={() => { onClose(); i.run(); }} className={`tap flex h-12 w-full items-center gap-3.5 rounded-xl px-2 text-start hover:bg-surface ${i.danger ? 'text-danger' : ''}`}><span className={i.danger ? '' : 'text-muted'}>{i.icon}</span>{i.label}</button>)}</div></Sheet>;
}
export function Confirm({ open, onClose, title, text, action, onYes, danger = true }: { open: boolean; onClose: () => void; title: string; text: string; action: string; onYes: () => Promise<unknown> | void; danger?: boolean }) {
  const { t } = useT(); const [busy, set] = useState(false);
  return <Sheet open={open} onClose={onClose} title={title}><p className="mb-5 text-muted">{text}</p><div className="flex gap-2"><Button v={danger ? 'danger' : 'solid'} busy={busy} className="flex-1" onClick={async () => { set(true); try { await onYes(); onClose(); } finally { set(false); } }}>{action}</Button><Button v="line" className="flex-1" onClick={onClose}>{t('تراجع', 'Annuler')}</Button></div></Sheet>;
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6"><AnimatePresence>{toasts.map((x) => <motion.div key={x.id} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="pointer-events-auto flex max-w-md items-center gap-4 card rounded-lg border border-line px-4 py-3 text-sm leading-5 text-ink">{x.tone === 'error' && <span className="size-2 shrink-0 rounded-full bg-danger" />}<span>{x.text}</span>{x.action && <button type="button" onClick={x.action.run} className="shrink-0 font-semibold underline underline-offset-4">{x.action.label}</button>}</motion.div>)}</AnimatePresence></div>;
}

/** Sticky page header with a back button that always leads somewhere. */
export function Head({ title, sub, children, back = true, bare }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; back?: boolean; bare?: boolean }) {
  const nav = useNavigate(); const { t } = useT();
  return <header className={`native-head sticky top-0 z-30 bg-bg pt-safe ${bare ? '' : 'border-b border-line'}`}><div className="flex h-[56px] items-center gap-1 px-2">{back ? <IconBtn label={t('رجوع', 'Retour')} onClick={() => (history.state?.idx > 0 ? nav(-1) : nav('/'))}><ArrowRight size={21} className="ltr:rotate-180" /></IconBtn> : <span className="w-2" />}<div className="min-w-0 flex-1"><h1 className="truncate text-[19px] font-bold leading-6">{title}</h1>{sub && <p className="truncate text-xs leading-4 text-muted">{sub}</p>}</div>{children}</div></header>;
}
export function Empty({ art, title, text, children }: { art?: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return <div className="native-empty flex flex-col items-center px-7 py-12 text-center">{art && <div className="mb-4">{art}</div>}<h2 className="font-semibold">{title}</h2>{text && <p className="mt-1 max-w-72 text-sm text-muted">{text}</p>}{children && <div className="mt-4 flex flex-wrap justify-center gap-2">{children}</div>}</div>;
}
export function Failed({ error, retry }: { error: string; retry: () => void }) { const { t } = useT(); return <Empty title={error}><Button v="line" size="sm" onClick={retry}>{t('إعادة المحاولة', 'Réessayer')}</Button></Empty>; }
export const PostSkeleton = ({ n = 5 }: { n?: number }) => <div aria-hidden>{Array.from({ length: n }, (_, i) => <div key={i} className="flex gap-3 border-b border-line px-4 py-4"><div className="skeleton size-10 rounded-full!" /><div className="flex-1 space-y-2.5 pt-1"><div className="skeleton h-3.5 w-36" /><div className="skeleton h-3.5 w-full" /><div className="skeleton h-3.5" style={{ width: `${45 + ((i * 17) % 40)}%` }} />{i % 3 === 1 && <div className="skeleton h-40 rounded-2xl!" />}</div></div>)}</div>;
export const RowSkeleton = ({ n = 6 }: { n?: number }) => <div aria-hidden>{Array.from({ length: n }, (_, i) => <div key={i} className="flex items-center gap-3 px-4 py-3"><div className="skeleton size-11 rounded-full!" /><div className="flex-1 space-y-2"><div className="skeleton h-3.5 w-32" /><div className="skeleton h-3 w-48" /></div></div>)}</div>;

/** Touch pull-to-refresh, active only when the page is already at its top. */
export function Pull({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: ReactNode }) {
  const [y, setY] = useState(0); const [busy, setBusy] = useState(false); const start = useRef<number | null>(null); const cur = useRef(0);
  return (
    <div onTouchStart={(e) => { start.current = scrollY <= 0 && !busy ? e.touches[0].clientY : null; }}
      onTouchMove={(e) => { if (start.current === null) return; const d = e.touches[0].clientY - start.current; cur.current = d > 8 ? Math.min(76, (d - 8) * 0.45) : 0; setY(cur.current); }}
      onTouchEnd={async () => { if (start.current === null) return; start.current = null; if (cur.current > 52) { setBusy(true); setY(48); try { await onRefresh(); } finally { setBusy(false); } } cur.current = 0; setY(0); }}>
      <div className="flex items-center justify-center overflow-hidden text-brand-ink" style={{ height: y, transition: start.current === null ? 'height .2s' : 'none' }}>{busy ? <Spinner /> : <span className="inline-block size-5 rounded-full border-2 border-current border-e-transparent" style={{ transform: `rotate(${y * 5}deg)`, opacity: Math.min(1, y / 52) }} />}</div>
      {children}
    </div>
  );
}
