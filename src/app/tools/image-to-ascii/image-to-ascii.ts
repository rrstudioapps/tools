// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Rampe di caratteri dal più vuoto al più pieno. */
export const CHARSETS = {
  standard: ' .:-=+*#%@',
  // rampa di 70 livelli di Paul Bourke («Character representation of grey scale images»), dal chiaro allo scuro
  detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$',
  blocks: ' ░▒▓█',
  minimal: ' .#',
} as const;
export const SET_IDS = ['standard', 'detailed', 'blocks', 'minimal', 'custom'] as const;
export type SetId = (typeof SET_IDS)[number];

export const MIN_COLS = 10;
export const MAX_COLS = 300;
export const MAX_ROWS = 600;
export const MAX_CUSTOM = 70;
export const MAX_PIXELS = 40_000_000;
/** Un carattere monospazio è alto circa il doppio di quanto è largo. */
export const CHAR_ASPECT = 2;

/** Rampa da usare; null se i caratteri personali sono meno di due. */
export function rampOf(set: SetId, custom: string): string[] | null {
  const chars = Array.from(set === 'custom' ? custom.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, MAX_CUSTOM) : CHARSETS[set]);
  return chars.length >= 2 ? chars : null;
}

export function clampCols(n: number): number {
  return Number.isFinite(n) ? Math.min(MAX_COLS, Math.max(MIN_COLS, Math.round(n))) : 100;
}

/** Colonne e righe che conservano le proporzioni; le immagini molto alte perdono colonne per restare in MAX_ROWS. */
export function gridSize(width: number, height: number, cols: number): { cols: number; rows: number } {
  const rows = Math.max(1, Math.round((cols * height) / width / CHAR_ASPECT));
  if (rows <= MAX_ROWS) return { cols, rows };
  return { cols: Math.max(1, Math.round((MAX_ROWS * CHAR_ASPECT * width) / height)), rows: MAX_ROWS };
}

/** Colore medio (RGB) di ogni cella; la trasparenza è composta sul grigio dello sfondo `bg` (0..255). */
export function sampleCells(data: Uint8ClampedArray, width: number, height: number, cols: number, rows: number, bg: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(cols * rows * 3);
  for (let r = 0; r < rows; r++) {
    const y0 = Math.floor((r * height) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((r + 1) * height) / rows));
    for (let c = 0; c < cols; c++) {
      const x0 = Math.floor((c * width) / cols);
      const x1 = Math.max(x0 + 1, Math.floor(((c + 1) * width) / cols));
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * width + x) * 4;
          const a = data[i + 3] / 255;
          red += data[i] * a + bg * (1 - a);
          green += data[i + 1] * a + bg * (1 - a);
          blue += data[i + 2] * a + bg * (1 - a);
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      out.set([red / n, green / n, blue / n], (r * cols + c) * 3);
    }
  }
  return out;
}

/** Luminosità e contrasto, entrambi da -100 a 100, su un canale 0..255. */
export function adjust(value: number, brightness: number, contrast: number): number {
  const c = contrast * 2.55;
  const factor = (259 * (c + 255)) / (255 * (259 - c));
  return Math.min(255, Math.max(0, factor * (value - 128) + 128 + brightness * 2.55));
}

/** Luma Rec. 709, 0..255. */
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Indice nella rampa. Su sfondo chiaro (testo scuro) le zone scure hanno i caratteri più pieni;
 * su sfondo scuro (`invert`) li hanno quelle chiare.
 */
export function charIndex(lum: number, levels: number, invert: boolean): number {
  const ink = invert ? lum / 255 : 1 - lum / 255;
  return Math.min(levels - 1, Math.max(0, Math.floor(ink * levels)));
}

export interface AsciiArt {
  cols: number;
  rows: number;
  /** Caratteri per riga. */
  chars: string[][];
  /** RGB per cella, dopo luminosità e contrasto. */
  colors: Uint8ClampedArray;
}

export function toAscii(cells: Uint8ClampedArray, cols: number, rows: number, ramp: string[], o: { invert: boolean; brightness: number; contrast: number }): AsciiArt {
  const colors = new Uint8ClampedArray(cells.length);
  for (let i = 0; i < cells.length; i++) colors[i] = adjust(cells[i], o.brightness, o.contrast);
  const chars = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols }, (_, c) => {
      const i = (r * cols + c) * 3;
      return ramp[charIndex(luminance(colors[i], colors[i + 1], colors[i + 2]), ramp.length, o.invert)];
    }),
  );
  return { cols, rows, chars, colors };
}

export function toText(art: AsciiArt): string {
  return art.chars.map((row) => row.join('').trimEnd()).join('\n');
}

/** Colore della cella arrotondato (32 livelli per canale) per accorciare l'HTML. */
export function cellColor(art: AsciiArt, row: number, col: number): string {
  const i = (row * art.cols + col) * 3;
  const hex = (v: number) => Math.min(255, Math.round(v / 8) * 8).toString(16).padStart(2, '0');
  return `#${hex(art.colors[i])}${hex(art.colors[i + 1])}${hex(art.colors[i + 2])}`;
}

export function pageColors(invert: boolean): { bg: string; fg: string } {
  return invert ? { bg: '#111111', fg: '#eeeeee' } : { bg: '#ffffff', fg: '#111111' };
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Pagina HTML autonoma; a colori, i caratteri vicini dello stesso colore condividono lo stesso span. */
export function toHtml(art: AsciiArt, o: { color: boolean; invert: boolean; lang: string }): string {
  const { bg, fg } = pageColors(o.invert);
  const body = art.chars
    .map((row, r) => {
      if (!o.color) return escapeHtml(row.join(''));
      let out = '';
      let run = '';
      let current = '';
      const flush = () => {
        if (run) out += `<span style="color:${current}">${escapeHtml(run)}</span>`;
        run = '';
      };
      row.forEach((ch, c) => {
        const color = cellColor(art, r, c);
        if (color !== current) {
          flush();
          current = color;
        }
        run += ch;
      });
      flush();
      return out;
    })
    .join('\n');
  return `<!doctype html>
<html lang="${o.lang === 'en' ? 'en' : 'it'}">
<head>
<meta charset="utf-8">
<title>ASCII art</title>
<style>body{margin:16px;background:${bg};color:${fg}}pre{font:12px/1.2 ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace}</style>
</head>
<body>
<pre>${body}</pre>
</body>
</html>
`;
}

export function outputName(source: string, ext: 'txt' | 'html' | 'png'): string {
  const base = source.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '_').trim() || 'image';
  return `${base}-ascii.${ext}`;
}
