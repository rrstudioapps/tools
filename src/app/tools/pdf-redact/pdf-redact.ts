// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools

/**
 * Oscuramento vero di parti di un PDF: le pagine con aree da oscurare vengono ridisegnate come immagini con i rettangoli
 * neri «bruciati» dentro, quindi il testo sotto non esiste più nel file. Le pagine senza aree restano com'erano (testo compreso).
 * Qui la parte pura: aree normalizzate e ricerca del testo; il disegno è in `pdf-redact-browser.ts`.
 */

/** Rettangolo in coordinate normalizzate (0–1) della pagina come si vede, origine in alto a sinistra. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Aree per pagina (indice da 0). */
export type Areas = Record<number, Rect[]>;

const clamp01 = (n: number): number => Math.min(1, Math.max(0, n));

/** Rettangolo dal trascinamento tra due punti (in qualunque verso), nei limiti della pagina; null se troppo piccolo. */
export function rectFromDrag(x0: number, y0: number, x1: number, y1: number, minSize = 0.004): Rect | null {
  const x = clamp01(Math.min(x0, x1));
  const y = clamp01(Math.min(y0, y1));
  const w = clamp01(Math.max(x0, x1)) - x;
  const h = clamp01(Math.max(y0, y1)) - y;
  return w < minSize || h < minSize ? null : { x, y, w, h };
}

/** Elemento di testo come lo dà pdf.js (getTextContent). */
export interface TextItem {
  str: string;
  /** [a, b, c, d, e, f]: e, f = origine (sulla linea di base) in punti, y verso l'alto. */
  transform: number[];
  /** Larghezza vera dell'elemento in punti (dai metrici del font del PDF). */
  width: number;
  height: number;
  /** Famiglia CSS con cui misurare il testo (da `content.styles[fontName].fontFamily`). */
  fontFamily?: string;
  /** pdf.js segnala un a capo dopo l'elemento. */
  hasEOL?: boolean;
}

/**
 * Larghezza di `text` scritto nel font di `item`, in un'unità qualsiasi: conta solo la proporzione rispetto alla
 * larghezza di tutto `item.str`. Nel browser si misura con canvas; senza misura si dà a ogni carattere la stessa larghezza.
 */
export type Measure = (text: string, item: TextItem) => number;
export const countMeasure: Measure = (text) => text.length;

const sizeOf = (it: TextItem): number => (Math.abs(it.height) > 0 ? Math.abs(it.height) : Math.abs(it.transform[3]) || 10);

/** Carattere della riga unita: posizione nell'elemento d'origine, o -1 per lo spazio aggiunto fra due elementi distanti. */
interface LineChar {
  ch: string;
  item: number;
  index: number;
}

/**
 * Unisce gli elementi consecutivi sulla stessa linea di base, così si trovano anche le parole spezzate fra due elementi
 * (cambio di font a metà parola, crenatura): fra due elementi separati da uno spazio visibile si mette uno spazio.
 */
function lines(items: readonly TextItem[]): LineChar[][] {
  const out: LineChar[][] = [];
  let cur: LineChar[] = [];
  let prev: TextItem | null = null;
  items.forEach((it, n) => {
    if (it.str === '' || it.width <= 0) {
      if (it.hasEOL && cur.length) (out.push(cur), (cur = []), (prev = null));
      return;
    }
    if (prev) {
      const size = Math.max(sizeOf(prev), sizeOf(it));
      const end = prev.transform[4] + prev.width;
      const gap = it.transform[4] - end;
      const sameLine = Math.abs(it.transform[5] - prev.transform[5]) <= 0.3 * size && gap >= -0.5 * size && gap <= 3 * size;
      if (!sameLine) (out.push(cur), (cur = []));
      else if (gap > 0.2 * size && !/\s$/.test(prev.str) && !/^\s/.test(it.str)) cur.push({ ch: ' ', item: -1, index: -1 });
    }
    for (let i = 0; i < it.str.length; i++) cur.push({ ch: it.str[i], item: n, index: i });
    prev = it;
    if (it.hasEOL) (out.push(cur), (cur = []), (prev = null));
  });
  if (cur.length) out.push(cur);
  return out;
}

/**
 * Aree che coprono le occorrenze di `query` (senza distinguere maiuscole; gli spazi contano come uno) nel testo di una
 * pagina non ruotata. Dentro un elemento la posizione viene da `measure` scalata alla larghezza vera dell'elemento;
 * a ogni lato si aggiunge mezzo carattere medio più `pad` punti: meglio coprire un po' di più che lasciare un pezzo leggibile.
 */
export function textHits(items: readonly TextItem[], query: string, pageW: number, pageH: number, measure: Measure = countMeasure, pad = 1.5): Rect[] {
  const q = query.trim().replace(/\s+/g, ' ').toLowerCase();
  if (q === '' || pageW <= 0 || pageH <= 0) return [];
  const scale = new Map<number, number>();
  const xAt = (n: number, i: number): number => {
    const it = items[n];
    if (!scale.has(n)) {
      const full = measure(it.str, it);
      scale.set(n, full > 0 ? it.width / full : 0);
    }
    const k = scale.get(n)!;
    return it.transform[4] + (k > 0 ? measure(it.str.slice(0, i), it) * k : (i / it.str.length) * it.width);
  };
  const out: Rect[] = [];
  for (const line of lines(items)) {
    // spazi consecutivi ridotti a uno, come nella query
    const chars = line.filter((c, i) => !(/\s/.test(c.ch) && i > 0 && /\s/.test(line[i - 1].ch)));
    const s = chars.map((c) => (/\s/.test(c.ch) ? ' ' : c.ch)).join('').toLowerCase();
    for (let i = s.indexOf(q); i !== -1; i = s.indexOf(q, i + q.length)) {
      let left = Infinity;
      let right = -Infinity;
      let bottom = Infinity;
      let top = -Infinity;
      for (const c of chars.slice(i, i + q.length)) {
        if (c.item < 0) continue;
        const it = items[c.item];
        const size = sizeOf(it);
        const half = it.width / it.str.length / 2;
        left = Math.min(left, xAt(c.item, c.index) - half - pad);
        right = Math.max(right, xAt(c.item, c.index + 1) + half + pad);
        bottom = Math.min(bottom, it.transform[5] - 0.25 * size - pad);
        top = Math.max(top, it.transform[5] + 0.85 * size + pad);
      }
      if (left === Infinity) continue;
      const r = rectFromDrag(left / pageW, 1 - top / pageH, right / pageW, 1 - bottom / pageH, 0);
      if (r) out.push(r);
    }
  }
  return out;
}

export function countAreas(a: Areas): { areas: number; pages: number } {
  let areas = 0;
  let pages = 0;
  for (const list of Object.values(a)) {
    if (list.length) pages++;
    areas += list.length;
  }
  return { areas, pages };
}
