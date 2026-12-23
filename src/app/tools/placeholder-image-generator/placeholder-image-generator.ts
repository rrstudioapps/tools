// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura del generatore di immagini segnaposto: dimensioni, colori, contrasto, SVG, snippet. */

export const MAX_SIDE = 8000;
/** Area massima di una singola immagine (16 megapixel): oltre, il canvas rischia di bloccare il browser. */
export const MAX_AREA = 16_000_000;
export const MAX_BATCH = 30;
/** Area totale massima di una serie. */
export const MAX_BATCH_AREA = 60_000_000;
/** Area massima per cui si offre il data URI raster (la stringa diventerebbe enorme). */
export const MAX_DATA_URI_AREA = 1_000_000;
export const MAX_TEXT = 80;

export type Format = 'png' | 'jpg' | 'svg' | 'webp';
export const FORMATS: readonly Format[] = ['png', 'jpg', 'svg', 'webp'];
export const MIME: Record<Format, string> = { png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp' };

export interface Size {
  w: number;
  h: number;
}

export interface Preset {
  id: string;
  w: number;
  h: number;
}

export const PRESETS: readonly Preset[] = [
  { id: '16:9', w: 1280, h: 720 },
  { id: '4:3', w: 800, h: 600 },
  { id: '1:1', w: 600, h: 600 },
  { id: '3:2', w: 900, h: 600 },
  { id: 'banner', w: 728, h: 90 },
  { id: 'hero', w: 1920, h: 600 },
];

export type SizeError = 'format' | 'range' | 'area';

export type SizeResult = { ok: true; size: Size } | { ok: false; error: SizeError };

/** Controlla i limiti di una dimensione già numerica. */
export function checkSize(w: number, h: number): SizeResult {
  if (!Number.isInteger(w) || !Number.isInteger(h)) return { ok: false, error: 'format' };
  if (w < 1 || h < 1 || w > MAX_SIDE || h > MAX_SIDE) return { ok: false, error: 'range' };
  if (w * h > MAX_AREA) return { ok: false, error: 'area' };
  return { ok: true, size: { w, h } };
}

/** Legge «800x600», «800 × 600», «800*600», «800,600» o un solo numero (quadrato). */
export function parseSize(text: string): SizeResult {
  const m = /^\s*(\d{1,6})(?:\s*[x×*,]\s*|\s+)(\d{1,6})\s*$|^\s*(\d{1,6})\s*$/i.exec(text);
  if (!m) return { ok: false, error: 'format' };
  const w = Number(m[1] ?? m[3]);
  const h = m[2] === undefined ? w : Number(m[2]);
  return checkSize(w, h);
}

export interface SizeLine {
  /** Numero di riga (da 1). */
  line: number;
  text: string;
  result: SizeResult;
}

/** Elenco di dimensioni: una per riga (o separate da «;»). Le righe vuote si ignorano. */
export function parseSizeList(text: string): SizeLine[] {
  const out: SizeLine[] = [];
  text.split(/\r?\n/).forEach((row, i) => {
    for (const part of row.split(';')) {
      if (part.trim() === '') continue;
      out.push({ line: i + 1, text: part.trim(), result: parseSize(part) });
    }
  });
  return out;
}

/** Controlla la serie: quantità e area totale. Restituisce null se va bene. */
export function checkBatch(sizes: readonly Size[]): 'empty' | 'tooMany' | 'tooBig' | null {
  if (sizes.length === 0) return 'empty';
  if (sizes.length > MAX_BATCH) return 'tooMany';
  if (sizes.reduce((n, s) => n + s.w * s.h, 0) > MAX_BATCH_AREA) return 'tooBig';
  return null;
}

// --- colori e contrasto ---

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Accetta #rgb e #rrggbb (con o senza #); restituisce il colore normalizzato «#rrggbb» in minuscolo o null. */
export function normalizeHex(text: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text.trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return '#' + h.toLowerCase();
}

export function hexToRgb(hex: string): Rgb | null {
  const n = normalizeHex(hex);
  if (!n) return null;
  return { r: parseInt(n.slice(1, 3), 16), g: parseInt(n.slice(3, 5), 16), b: parseInt(n.slice(5, 7), 16) };
}

/** Luminanza relativa WCAG 2.x (0-1). */
export function luminance(c: Rgb): number {
  const f = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
}

/** Rapporto di contrasto WCAG (da 1 a 21) fra due colori esadecimali; null se uno non è valido. */
export function contrastRatio(a: string, b: string): number | null {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  if (!ca || !cb) return null;
  const la = luminance(ca);
  const lb = luminance(cb);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Rapporto con due decimali, troncato: 4,497 non deve leggersi «4,50» (WCAG non arrotonda). */
export function formatRatio(ratio: number, lang: string): string {
  const text = (Math.floor(ratio * 100 + 1e-9) / 100).toFixed(2);
  return lang === 'it' ? text.replace('.', ',') : text;
}

export type ContrastLevel = 'aaa' | 'aa' | 'large' | 'fail';

/** Livello: AAA da 7, AA da 4,5, solo testo grande da 3, altrimenti insufficiente. */
export function contrastLevel(ratio: number): ContrastLevel {
  if (ratio >= 7) return 'aaa';
  if (ratio >= 4.5) return 'aa';
  if (ratio >= 3) return 'large';
  return 'fail';
}

/** Nero o bianco, quello che contrasta di più con lo sfondo. */
export function bestTextColor(bg: string): string {
  const w = contrastRatio(bg, '#ffffff') ?? 0;
  const k = contrastRatio(bg, '#000000') ?? 0;
  return w >= k ? '#ffffff' : '#000000';
}

// --- testo, SVG, snippet ---

export function defaultText(w: number, h: number): string {
  return `${w}×${h}`;
}

/** Testo da scrivere: quello dell'utente (ripulito e accorciato) o «L×A». */
export function labelFor(text: string, w: number, h: number): string {
  // surrogati spaiati e non-caratteri: in XML non sono ammessi e `encodeURIComponent` lancerebbe
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u001f\u007f\ufffe\uffff]|\p{Surrogate}/gu, ' ').replace(/\s+/g, ' ').trim();
  // per code point, per non spezzare a metà un'emoji
  const t = Array.from(clean).slice(0, MAX_TEXT).join('').trim();
  return t || defaultText(w, h);
}

/** Corpo del testo in pixel: sta nell'immagine in larghezza (circa 0,6 em per carattere) e occupa al massimo il 22% dell'altezza. */
export function fontSizeFor(w: number, h: number, label: string): number {
  const len = Math.max(1, [...label].length);
  const size = Math.min(h * 0.22, (w * 0.86) / (len * 0.6));
  return Math.max(6, Math.round(size));
}

export function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

export const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

/** SVG dell'immagine segnaposto (colori già validati dal chiamante). */
export function buildSvg(w: number, h: number, bg: string, fg: string, text: string): string {
  const label = labelFor(text, w, h);
  const size = fontSizeFor(w, h, label);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<rect width="100%" height="100%" fill="${bg}"/>` +
    `<text x="50%" y="50%" fill="${fg}" font-family='${FONT_STACK.replace(/"/g, '&quot;')}' font-size="${size}" font-weight="700" text-anchor="middle" dominant-baseline="central">${escapeXml(label)}</text>` +
    `</svg>`
  );
}

export function svgDataUri(svg: string): string {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

/** Snippet `<img>` con la sorgente data (già un data URI). L'alt è l'etichetta, escapata. */
export function htmlSnippet(src: string, w: number, h: number, alt: string): string {
  return `<img src="${src}" width="${w}" height="${h}" alt="${escapeXml(alt)}">`;
}

export function fileName(w: number, h: number, format: Format): string {
  return `placeholder-${w}x${h}.${format}`;
}

/** Nomi unici in una serie (due righe uguali non si sovrascrivono nello ZIP). */
export function uniqueNames(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((n) => {
    const k = seen.get(n) ?? 0;
    seen.set(n, k + 1);
    if (k === 0) return n;
    const dot = n.lastIndexOf('.');
    return `${n.slice(0, dot)}-${k + 1}${n.slice(dot)}`;
  });
}
