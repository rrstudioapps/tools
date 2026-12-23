// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { FONTS, type FontId, type FontSpec } from './ascii-art-text.fonts';

export { FONT_IDS, type FontId } from './ascii-art-text.fonts';

export type Align = 'left' | 'center' | 'right';
export const ALIGNS: readonly Align[] = ['left', 'center', 'right'];

export const MAX_TEXT = 500;
export const WIDTH_LIMITS = { min: 20, max: 300 } as const;
export const DEFAULT_FILL = '█';
export const DEFAULT_WIDTH = 80;

export interface ArtOptions {
  font: FontId;
  /** Carattere (anche uno solo, anche emoji) che sostituisce i punti pieni. */
  fill: string;
  /** Larghezza massima in colonne; le parole che non ci stanno vanno a capo. */
  width: number;
  align: Align;
  /** Colonne vuote fra una lettera e la successiva (0-3). */
  spacing: number;
}

export const DEFAULT_OPTIONS: ArtOptions = { font: 'block', fill: DEFAULT_FILL, width: DEFAULT_WIDTH, align: 'left', spacing: 1 };

export interface ArtResult {
  /** Testo disegnato (righe separate da \n, senza spazi finali). */
  text: string;
  /** Larghezza della riga più lunga, in colonne. */
  columns: number;
  rows: number;
  /** Caratteri non supportati, senza doppioni (nell'ordine di comparsa). */
  unsupported: string[];
}

/** Numero da un valore di campo: il campo vuoto non è zero. */
const toNumber = (v: unknown): number => (typeof v === 'string' && v.trim() === '' ? NaN : Number(v));

export function clampWidth(v: unknown, fallback = DEFAULT_WIDTH): number {
  const n = toNumber(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(WIDTH_LIMITS.max, Math.max(WIDTH_LIMITS.min, Math.round(n)));
}

export function clampSpacing(v: unknown, fallback = 1): number {
  const n = toNumber(v);
  return Number.isFinite(n) ? Math.min(3, Math.max(0, Math.round(n))) : fallback;
}

/** Primo carattere (punto di codice) della stringa; se è vuoto o è uno spazio si usa il predefinito. */
export function cleanFill(v: string): string {
  const c = Array.from(v.trim())[0];
  return c ?? DEFAULT_FILL;
}

/** Carattere come lo cerca il font: maiuscolo e senza accenti. */
export function normalizeChar(ch: string): string {
  const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
  return base.toUpperCase();
}

/** Costruisce le righe del glifo già scalate/inclinate, oppure null se il carattere non è nel font. */
function glyphRows(font: FontSpec, ch: string): string[] | null {
  const raw = font.glyphs[normalizeChar(ch)];
  if (!raw) return null;
  const maxShift = font.slantDiv > 0 ? Math.floor((font.height - 1) / font.slantDiv) : 0;
  return raw.map((row, i) => {
    const scaled = font.hscale > 1 ? Array.from(row, (c) => c.repeat(font.hscale)).join('') : row;
    if (maxShift === 0) return scaled;
    const shift = Math.floor((font.height - 1 - i) / font.slantDiv);
    return ' '.repeat(shift) + scaled + ' '.repeat(maxShift - shift);
  });
}

type Glyph = { rows: string[]; width: number };

/** Unisce i glifi di una sequenza in `height` righe, con `spacing` colonne vuote fra l'uno e l'altro. */
function joinGlyphs(glyphs: Glyph[], height: number, spacing: number): string[] {
  const gap = ' '.repeat(spacing);
  const out: string[] = [];
  for (let r = 0; r < height; r++) out.push(glyphs.map((gl) => gl.rows[r]).join(gap));
  return out;
}

const widthOf = (glyphs: Glyph[], spacing: number): number => glyphs.reduce((a, gl) => a + gl.width, 0) + Math.max(0, glyphs.length - 1) * spacing;

/** Disegna il testo: a capo sulle parole quando supera la larghezza, righe vuote per gli a capo del testo. */
export function renderArt(input: string, opts: ArtOptions): ArtResult {
  const font = FONTS[opts.font];
  const spacing = clampSpacing(opts.spacing);
  const limit = clampWidth(opts.width);
  const fill = cleanFill(opts.fill);
  const unsupported: string[] = [];
  const seen = new Set<string>();
  const blocks: string[][] = []; // ogni elemento è una riga di testo già disegnata (font.height righe)

  const cache = new Map<string, Glyph | null>();
  const glyphOf = (ch: string): Glyph | null => {
    if (cache.has(ch)) return cache.get(ch)!;
    const rows = glyphRows(font, ch);
    const gl = rows ? { rows, width: Array.from(rows[0]).length } : null;
    cache.set(ch, gl);
    return gl;
  };

  const text = input.slice(0, MAX_TEXT).replace(/\r\n?/g, '\n').replace(/\t/g, ' ');
  for (const para of text.split('\n')) {
    // sequenze di glifi per parola (si scartano i caratteri non supportati)
    const words: Glyph[][] = [];
    for (const word of para.split(' ')) {
      const gl: Glyph[] = [];
      for (const ch of Array.from(word)) {
        const g = glyphOf(ch);
        if (g) gl.push(g);
        else if (!seen.has(ch)) {
          seen.add(ch);
          unsupported.push(ch);
        }
      }
      words.push(gl);
    }
    const space = glyphOf(' ') as Glyph;
    let line: Glyph[] = [];
    const flush = (): void => {
      blocks.push(joinGlyphs(line, font.height, spacing));
      line = [];
    };
    const sep = (): Glyph[] => (line.length > 0 ? [space] : []);
    for (const word of words) {
      if (word.length === 0) {
        // spazi doppi o riga vuota: uno spazio in più, ma mai a inizio riga
        if (line.length > 0 && widthOf([...line, space], spacing) <= limit) line.push(space);
        continue;
      }
      if (widthOf([...line, ...sep(), ...word], spacing) <= limit) {
        line.push(...sep(), ...word);
        continue;
      }
      if (line.length > 0) flush();
      // parola più larga della riga: si spezza fra una lettera e l'altra
      for (const gl of word) {
        if (line.length > 0 && widthOf([...line, gl], spacing) > limit) flush();
        line.push(gl);
      }
    }
    // riga vuota se il paragrafo era vuoto, altrimenti l'ultima riga costruita
    if (line.length > 0 || words.every((w) => w.length === 0)) flush();
  }

  // si toglie la riga finale vuota (testo che finisce con a capo) ma si tengono quelle in mezzo
  while (blocks.length > 0 && blocks[blocks.length - 1].every((r) => r.trim() === '')) blocks.pop();

  const columns = blocks.reduce((m, b) => Math.max(m, ...b.map((r) => Array.from(r.trimEnd()).length)), 0);
  const lines: string[] = [];
  blocks.forEach((b, bi) => {
    if (bi > 0) lines.push('');
    // lo spostamento è uno solo per tutta la riga di testo: riga per riga le lettere si deformerebbero
    const pad = columns - b.reduce((m, r) => Math.max(m, Array.from(r.trimEnd()).length), 0);
    const shift = opts.align === 'center' ? Math.floor(pad / 2) : opts.align === 'right' ? pad : 0;
    for (const row of b) {
      const t = row.trimEnd();
      lines.push(t === '' ? '' : ' '.repeat(shift) + t);
    }
  });
  const out = lines.map((l) => l.replaceAll('#', fill)).join('\n');
  return { text: out, columns, rows: lines.length, unsupported };
}

/** Dimensioni in pixel del PNG: caratteri a cella fissa, ridotte se la tela supera `maxPx` per lato. */
export function pngLayout(columns: number, rows: number, cellW: number, cellH: number, pad: number, maxPx = 16000): { w: number; h: number; scale: number } {
  const rawW = columns * cellW + 2 * pad;
  const rawH = rows * cellH + 2 * pad;
  const scale = Math.min(1, maxPx / Math.max(rawW, rawH, 1));
  return { w: Math.max(1, Math.round(rawW * scale)), h: Math.max(1, Math.round(rawH * scale)), scale };
}
