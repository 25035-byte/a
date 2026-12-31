/** Re-encodes an image in the browser. Drawing to a canvas drops EXIF data, including GPS position. */
export async function compress(file: File, max = 1600, limit = 900_000): Promise<{ blob: Blob; w: number; h: number }> {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { throw new Error('image'); }
  let k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  for (let q = 0.82; ; q -= 0.12) {
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
    const blob = (await enc(c, 'image/webp', q)) ?? (await enc(c, 'image/jpeg', q));
    if (!blob) throw new Error('image');
    if (blob.size <= limit || q < 0.4) { bmp.close(); return { blob, w, h }; }
    k *= 0.85;
  }
}
// Safari answers a WebP request with PNG, so the type has to be checked
const enc = (c: HTMLCanvasElement, type: string, q: number) => new Promise<Blob | null>((r) => c.toBlob((b) => r(b?.type === type ? b : null), type, q));
