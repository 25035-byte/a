import { tr } from './i18n';
import type { Post } from './types';

/** Draws a post as a 1080×1920 story image. Anonymous posts carry no name, and no link that would add one. */
export async function postCard(p: Post): Promise<File> {
  await document.fonts.ready; const F = '"IBM Plex Sans Arabic", sans-serif';
  await Promise.all([document.fonts.load(`600 40px ${F}`, 'مجهول'), document.fonts.load(`500 40px ${F}`, 'مجهول')]);
  const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#5b3bc4'; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(255,255,255,.13)'; g.lineWidth = 4; // lozenges from the walls of Oualata
  for (let y = 0; y <= H; y += 120) for (let x = 0; x <= W; x += 120) { for (const r of [48, 24]) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.stroke(); } }
  const q = p.ask_body ?? (p.question ? tr(p.question.ar, p.question.fr) : null);
  const body = p.body || tr('منشور مصوّر', 'Publication en images');
  const rtl = /[\u0600-\u06FF]/.test(body); const pad = 84, x0 = 80, w = W - 160;
  const wrap = (s: string, font: string, max: number) => { g.font = font; const L: string[] = []; for (const para of s.split('\n')) { let l = ''; for (const word of para.split(' ')) { const n = l ? l + ' ' + word : word; if (g.measureText(n).width > max && l) { L.push(l); l = word; } else l = n; } L.push(l); } return L; };
  let fs = 62, lines: string[] = [], ql: string[] = [];
  const maxH = 1080;
  for (; fs >= 34; fs -= 4) { lines = wrap(body, `500 ${fs}px ${F}`, w - pad * 2); ql = q ? wrap(q, `600 38px ${F}`, w - pad * 2 - 40) : []; if (lines.length * fs * 1.6 + ql.length * 60 + (q ? 90 : 0) < maxH) break; }
  const cap = Math.floor((maxH - ql.length * 60) / (fs * 1.6)); if (lines.length > cap) { lines = lines.slice(0, cap); lines[cap - 1] += '…'; }
  const qh = q ? ql.length * 60 + 90 : 0, h = pad * 2 + 130 + qh + lines.length * fs * 1.6, y0 = Math.round((H - h) / 2) - 40;
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x0, y0, w, h, 44); g.fill();
  g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = 'start'; const sx = rtl ? x0 + w - pad : x0 + pad; let y = y0 + pad + 44;
  g.fillStyle = '#1d1729'; g.font = `600 44px ${F}`; g.fillText(p.author ? p.author.name : tr('مجهول', 'Anonyme'), sx, y);
  if (p.author) { g.fillStyle = '#6a637c'; g.font = `400 32px ${F}`; g.fillText(rtl ? `\u200E@${p.author.username}` : '@' + p.author.username, sx, y + 48); }
  y += p.author ? 140 : 110;
  if (q) { g.fillStyle = '#eeeafb'; g.beginPath(); g.roundRect(x0 + pad, y - 50, w - pad * 2, ql.length * 60 + 40, 24); g.fill(); g.fillStyle = '#4a2db0'; g.font = `600 38px ${F}`; ql.forEach((l, i) => g.fillText(l, rtl ? sx - 24 : sx + 24, y + 6 + i * 60)); y += qh; }
  g.fillStyle = '#1d1729'; g.font = `500 ${fs}px ${F}`; lines.forEach((l, i) => g.fillText(l, sx, y + i * fs * 1.6));
  // mark + wordmark
  g.fillStyle = '#fff'; g.font = `700 56px ${F}`; g.direction = 'rtl'; g.textAlign = 'center'; g.fillText('مجهول', W / 2, H - 170);
  g.font = `400 32px ${F}`; g.globalAlpha = 0.85; g.fillText(location.host, W / 2, H - 112);
  const b = await new Promise<Blob>((r, n) => c.toBlob((x) => (x ? r(x) : n(new Error('image'))), 'image/png'));
  return new File([b], `majhoul-${p.id}.png`, { type: 'image/png' });
}
export async function shareFile(f: File) {
  if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ files: [f] }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  saveBlob(f, f.name);
}
export function saveBlob(b: Blob, name: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
