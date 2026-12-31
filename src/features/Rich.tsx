import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '@/lib/i18n';

const RE = /(https?:\/\/[^\s<]+[^\s<.,،؛:!?؟)])|#([\p{L}\p{N}_\u064B-\u065F]{2,40})|@([A-Za-z][A-Za-z0-9_]{2,19})/gu;
/** Text is rendered as React nodes, never as HTML, so nothing a member writes can run. */
export function Rich({ text, clamp }: { text: string; clamp?: number }) {
  const { t } = useT(); const [open, setOpen] = useState(!clamp || text.length <= clamp * 1.25);
  const s = open ? text : text.slice(0, clamp).replace(/\s+\S*$/, '') + '…';
  const out: React.ReactNode[] = []; let i = 0;
  for (const m of s.matchAll(RE)) {
    out.push(<Fragment key={i}>{s.slice(i, m.index)}</Fragment>);
    const c = 'text-brand-ink hover:underline'; const stop = (e: React.MouseEvent) => e.stopPropagation();
    if (m[1]) out.push(<a key={'u' + m.index} href={m[1]} target="_blank" rel="noopener noreferrer nofollow ugc" onClick={stop} className={c} dir="ltr">{m[1].replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}</a>);
    else if (m[2]) out.push(<Link key={'t' + m.index} to={`/tag/${encodeURIComponent(m[2].toLowerCase())}`} onClick={stop} className={c}>#{m[2]}</Link>);
    else out.push(<Link key={'m' + m.index} to={`/u/${m[3].toLowerCase()}`} onClick={stop} className={c}><bdi>@{m[3]}</bdi></Link>);
    i = m.index + m[0].length;
  }
  out.push(<Fragment key="z">{s.slice(i)}</Fragment>);
  return <p dir="auto" className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{out}{!open && <button type="button" onClick={(e) => { e.stopPropagation(); setOpen(true); }} className="ms-1 font-medium text-brand-ink">{t('عرض المزيد', 'Voir plus')}</button>}</p>;
}
