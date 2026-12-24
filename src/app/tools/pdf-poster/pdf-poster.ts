// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Poster: una pagina (PDF o immagine) ingrandita e divisa su più fogli da incollare.
 * Misure in punti PDF. Le coordinate della «composizione» (l'area che si ottiene incollando i fogli) partono
 * dall'angolo in alto a sinistra; solo al disegno si passa al sistema del PDF (origine in basso).
 */
import { degrees } from 'pdf-lib';
import { PRODUCER, openForEdit } from '../pdf-common/pdf-file';
import { placePage } from '../pdf-nup/pdf-nup';

export const MM = 72 / 25.4;
/** Punti per pixel di un'immagine al 100% (96 dpi, come sullo schermo). */
export const PT_PER_PX = 72 / 96;
export const PAPERS = { A4: [595.28, 841.89], A3: [841.89, 1190.55], Letter: [612, 792] } as const;
export type Paper = keyof typeof PAPERS;
export type Orientation = 'auto' | 'portrait' | 'landscape';
export type Mode = 'sheets' | 'scale';

export const MAX_SHEETS = 100;
export const MAX_SIDE_SHEETS = 10;
export const LIMITS = {
  scale: { min: 10, max: 2000 },
  marginMm: { min: 0, max: 30 },
  overlapMm: { min: 0, max: 50 },
} as const;
/** Margine minimo perché crocini ed etichette stiano fuori dall'area stampata. */
export const MARKS_MIN_MM = 3;
export const LABELS_MIN_MM = 5;

export interface PosterOptions {
  paper: Paper;
  orientation: Orientation;
  mode: Mode;
  cols: number;
  rows: number;
  /** Ingrandimento in percentuale (solo modalità «scale»). */
  scale: number;
  marginMm: number;
  overlapMm: number;
  marks: boolean;
  labels: boolean;
}

export const DEFAULTS: PosterOptions = {
  paper: 'A4',
  orientation: 'auto',
  mode: 'sheets',
  cols: 2,
  rows: 2,
  scale: 200,
  marginMm: 10,
  overlapMm: 10,
  marks: true,
  labels: true,
};

export interface Tile {
  col: number;
  row: number;
  /** Angolo in alto a sinistra dell'area stampabile del foglio nella composizione. */
  x: number;
  y: number;
}

export interface Plan {
  sheetWidth: number;
  sheetHeight: number;
  landscape: boolean;
  margin: number;
  overlap: number;
  /** Area stampabile di un foglio. */
  areaWidth: number;
  areaHeight: number;
  cols: number;
  rows: number;
  /** Composizione: l'area totale dei fogli incollati. */
  width: number;
  height: number;
  /** Rettangolo del poster dentro la composizione (origine in alto a sinistra). */
  poster: { x: number; y: number; width: number; height: number };
  scale: number;
  /** Fogli con almeno un pezzo di poster, in ordine di lettura. */
  tiles: Tile[];
  /** Fogli della griglia rimasti vuoti e quindi non prodotti. */
  blank: number;
}

export type PlanError = 'source' | 'grid' | 'scale' | 'margin' | 'overlap' | 'tooMany';
export type PlanResult = { ok: true; plan: Plan } | { ok: false; error: PlanError };

const EPS = 0.01;
const within = (v: number, r: { min: number; max: number }): boolean => Number.isFinite(v) && v >= r.min && v <= r.max;
const isCount = (v: number): boolean => Number.isInteger(v) && v >= 1 && v <= MAX_SIDE_SHEETS;

/** Fogli necessari per coprire `size` con area `area` e sovrapposizione `overlap`. */
export function sheetsFor(size: number, area: number, overlap: number): number {
  return size <= area + EPS ? 1 : Math.ceil((size - overlap - EPS) / (area - overlap));
}

function planFor(srcW: number, srcH: number, o: PosterOptions, landscape: boolean): PlanResult {
  const [w, h] = PAPERS[o.paper];
  const sheetWidth = landscape ? h : w;
  const sheetHeight = landscape ? w : h;
  const margin = o.marginMm * MM;
  const overlap = o.overlapMm * MM;
  const areaWidth = sheetWidth - 2 * margin;
  const areaHeight = sheetHeight - 2 * margin;
  if (overlap >= Math.min(areaWidth, areaHeight) / 2) return { ok: false, error: 'overlap' };

  let scale: number;
  let cols: number;
  let rows: number;
  if (o.mode === 'sheets') {
    cols = o.cols;
    rows = o.rows;
    const aw = cols * areaWidth - (cols - 1) * overlap;
    const ah = rows * areaHeight - (rows - 1) * overlap;
    scale = Math.min(aw / srcW, ah / srcH);
  } else {
    scale = o.scale / 100;
    cols = sheetsFor(srcW * scale, areaWidth, overlap);
    rows = sheetsFor(srcH * scale, areaHeight, overlap);
  }
  if (cols * rows > MAX_SHEETS) return { ok: false, error: 'tooMany' };

  const width = cols * areaWidth - (cols - 1) * overlap;
  const height = rows * areaHeight - (rows - 1) * overlap;
  const pw = srcW * scale;
  const ph = srcH * scale;
  const poster = { x: (width - pw) / 2, y: (height - ph) / 2, width: pw, height: ph };

  const tiles: Tile[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * (areaWidth - overlap);
      const y = row * (areaHeight - overlap);
      // un foglio serve solo se ha un pezzo di poster non già coperto per intero dalla sovrapposizione
      const seenW = Math.min(x + areaWidth, poster.x + pw) - Math.max(x, poster.x);
      const seenH = Math.min(y + areaHeight, poster.y + ph) - Math.max(y, poster.y);
      if (seenW > Math.min(overlap, pw - 2 * EPS) + EPS && seenH > Math.min(overlap, ph - 2 * EPS) + EPS) tiles.push({ col, row, x, y });
    }
  }
  return {
    ok: true,
    plan: { sheetWidth, sheetHeight, landscape, margin, overlap, areaWidth, areaHeight, cols, rows, width, height, poster, scale, tiles, blank: cols * rows - tiles.length },
  };
}

/** Disposizione dei fogli. Con l'orientamento automatico: il poster più grande (a fogli) o meno fogli (a scala). */
export function planPoster(srcW: number, srcH: number, o: PosterOptions): PlanResult {
  if (!(srcW > 0 && srcH > 0 && Number.isFinite(srcW) && Number.isFinite(srcH))) return { ok: false, error: 'source' };
  if (!within(o.marginMm, LIMITS.marginMm)) return { ok: false, error: 'margin' };
  if (!within(o.overlapMm, LIMITS.overlapMm)) return { ok: false, error: 'overlap' };
  if (o.mode === 'sheets') {
    if (!isCount(o.cols) || !isCount(o.rows)) return { ok: false, error: 'grid' };
  } else if (!within(o.scale, LIMITS.scale)) return { ok: false, error: 'scale' };

  if (o.orientation !== 'auto') return planFor(srcW, srcH, o, o.orientation === 'landscape');
  const a = planFor(srcW, srcH, o, false);
  const b = planFor(srcW, srcH, o, true);
  if (!a.ok) return b.ok ? b : a;
  if (!b.ok) return a;
  const better =
    o.mode === 'sheets'
      ? b.plan.scale > a.plan.scale + 1e-9
      : b.plan.tiles.length < a.plan.tiles.length;
  return better ? b : a;
}

/** Orientamento EXIF (1-8) di un JPEG; 1 se non c'è o i dati sono incompleti. */
export function jpegOrientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let at = 2;
  while (at + 4 <= b.length && b[at] === 0xff) {
    const marker = b[at + 1];
    if (marker === 0xda) break;
    const len = view.getUint16(at + 2);
    // APP1 con intestazione «Exif\0\0»
    if (marker === 0xe1 && at + 18 <= b.length && view.getUint32(at + 4) === 0x45786966) {
      const tiff = at + 10;
      const le = view.getUint16(tiff) === 0x4949;
      const ifd = tiff + view.getUint32(tiff + 4, le);
      if (ifd + 2 > b.length) return 1;
      const n = view.getUint16(ifd, le);
      for (let i = 0; i < n; i++) {
        const entry = ifd + 2 + i * 12;
        if (entry + 12 > b.length) return 1;
        if (view.getUint16(entry, le) === 0x0112) {
          const v = view.getUint16(entry + 8, le);
          return v >= 1 && v <= 8 ? v : 1;
        }
      }
      return 1;
    }
    at += 2 + len;
  }
  return 1;
}

export type PosterSource =
  | { kind: 'pdf'; bytes: Uint8Array; page: number }
  | { kind: 'png' | 'jpg'; bytes: Uint8Array; width: number; height: number };

/** Misure in punti della pagina così come si vede (ritaglio e rotazione applicati). */
export async function pdfPageSize(bytes: Uint8Array, index: number): Promise<{ width: number; height: number }> {
  const page = (await openForEdit(bytes)).getPage(index);
  const b = page.getCropBox();
  const turned = Math.abs(page.getRotation().angle % 180) === 90;
  return turned ? { width: b.height, height: b.width } : { width: b.width, height: b.height };
}

/** Testo in basso a sinistra di ogni foglio. `n` parte da 1, come riga e colonna. */
export type SheetLabel = (n: number, total: number, row: number, col: number) => string;

/** Crea il PDF dei fogli. Il contenuto è incorporato una volta sola e resta vettoriale se l'origine è un PDF. */
export async function buildPoster(src: PosterSource, plan: Plan, o: Pick<PosterOptions, 'marks' | 'labels' | 'marginMm'>, label: SheetLabel): Promise<Uint8Array> {
  const lib = await import('pdf-lib');
  const { PDFDocument, StandardFonts, rgb } = lib;
  const out = await PDFDocument.create();
  out.setProducer(PRODUCER);
  out.setCreator(PRODUCER);

  let draw: (page: import('pdf-lib').PDFPage, x: number, y: number) => void;
  const { width: pw, height: ph } = plan.poster;
  if (src.kind === 'pdf') {
    const p = (await openForEdit(src.bytes)).getPage(src.page);
    const b = p.getCropBox();
    const e = await out.embedPage(p, { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height });
    const angle = p.getRotation().angle;
    draw = (page, x, y) => {
      const pl = placePage({ x, y, width: pw, height: ph }, e.width, e.height, angle);
      page.drawPage(e, { x: pl.x, y: pl.y, xScale: pl.scale, yScale: pl.scale, rotate: degrees(pl.rotate) });
    };
  } else {
    const img = src.kind === 'png' ? await out.embedPng(src.bytes) : await out.embedJpg(src.bytes);
    draw = (page, x, y) => page.drawImage(img, { x, y, width: pw, height: ph });
  }

  const font = o.labels && o.marginMm >= LABELS_MIN_MM ? await out.embedFont(StandardFonts.Helvetica) : null;
  const marks = o.marks && o.marginMm >= MARKS_MIN_MM;
  const gray = rgb(0.35, 0.35, 0.35);
  const { margin: m, areaWidth: aw, areaHeight: ah, sheetWidth: sw, sheetHeight: sh } = plan;

  plan.tiles.forEach((t, i) => {
    const page = out.addPage([sw, sh]);
    page.pushOperators(lib.pushGraphicsState(), lib.rectangle(m, m, aw, ah), lib.clip(), lib.endPath());
    draw(page, m + plan.poster.x - t.x, sh - m - (plan.poster.y - t.y) - ph);
    page.pushOperators(lib.popGraphicsState());

    if (marks) {
      const len = Math.min(m - MM, 6 * MM);
      const line = (x1: number, y1: number, x2: number, y2: number, dash?: number[]) =>
        page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4, color: gray, dashArray: dash });
      // crocini ai quattro angoli dell'area stampata, tutti nel margine
      for (const [x, dx] of [[m, -1], [m + aw, 1]]) {
        for (const [y, dy] of [[m, -1], [m + ah, 1]]) {
          line(x + dx * MM, y, x + dx * (MM + len), y);
          line(x, y + dy * MM, x, y + dy * (MM + len));
        }
      }
      // tacche tratteggiate dove va a finire il bordo del foglio successivo (a destra e sotto)
      if (plan.overlap > 0 && t.col < plan.cols - 1) {
        const x = m + aw - plan.overlap;
        line(x, m - MM, x, m - MM - len, [2, 1]);
        line(x, m + ah + MM, x, m + ah + MM + len, [2, 1]);
      }
      if (plan.overlap > 0 && t.row < plan.rows - 1) {
        const y = m + plan.overlap;
        line(m - MM, y, m - MM - len, y, [2, 1]);
        line(m + aw + MM, y, m + aw + MM + len, y, [2, 1]);
      }
    }
    if (font) {
      const size = 7;
      page.drawText(label(i + 1, plan.tiles.length, t.row + 1, t.col + 1), { x: m + 9 * MM, y: (m - size) / 2 + 1, size, font, color: gray });
    }
  });
  return out.save({ useObjectStreams: true });
}
