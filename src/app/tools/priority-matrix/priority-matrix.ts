// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Matrici a quattro riquadri (Eisenhower, impatto/sforzo) e punteggio RICE: logica pura. */

export type MatrixKind = 'eisenhower' | 'effort';
export type Mode = MatrixKind | 'rice';
export const MODES: readonly Mode[] = ['eisenhower', 'effort', 'rice'];

export const MAX_ITEMS = 100;
export const MAX_TITLE = 200;

/**
 * Riquadri nell'ordine di lettura (alto a sinistra, alto a destra, basso a sinistra, basso a destra); 4 = da sistemare.
 * Eisenhower: 0 urgente e importante, 1 importante non urgente, 2 urgente non importante, 3 né l'uno né l'altro
 * (in tabella: righe = importanza, colonne = urgenza).
 * Impatto/sforzo: 0 alto impatto e poco sforzo, 1 alto impatto e molto sforzo, 2 basso e poco, 3 basso e molto.
 */
export type Quadrant = 0 | 1 | 2 | 3 | 4;
export const QUADRANTS: readonly Quadrant[] = [0, 1, 2, 3, 4];
export const UNSORTED: Quadrant = 4;

export interface Card {
  id: number;
  title: string;
  q: Quadrant;
}

export const IMPACTS = [3, 2, 1, 0.5, 0.25] as const;

export interface RiceItem {
  id: number;
  title: string;
  /** Testi come digitati: la validità si controlla al calcolo. */
  reach: string;
  impact: number;
  /** Percentuale 0-100. */
  confidence: string;
  effort: string;
}

export function cleanTitle(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim().slice(0, MAX_TITLE);
}

/** Più righe incollate = più voci; righe vuote ignorate. */
export function splitTitles(text: string): string[] {
  return text.split(/\r\n|\r|\n/).map(cleanTitle).filter(Boolean);
}

export function nextId(list: readonly { id: number }[]): number {
  return list.reduce((m, x) => Math.max(m, x.id), 0) + 1;
}

export function addCards(list: readonly Card[], titles: readonly string[], q: Quadrant): Card[] {
  const out = [...list];
  let id = nextId(list);
  for (const title of titles.slice(0, Math.max(0, MAX_ITEMS - list.length))) out.push({ id: id++, title, q });
  return out;
}

/** Sposta una voce in un riquadro, in coda oppure prima di `beforeId` (dello stesso riquadro). */
export function moveCard(list: readonly Card[], id: number, q: Quadrant, beforeId?: number): Card[] {
  const card = list.find((c) => c.id === id);
  if (!card || beforeId === id) return [...list];
  const rest = list.filter((c) => c.id !== id);
  const at = beforeId === undefined ? -1 : rest.findIndex((c) => c.id === beforeId && c.q === q);
  rest.splice(at < 0 ? rest.length : at, 0, { ...card, q });
  return rest;
}

/** Scambia la voce con la precedente (-1) o la successiva (+1) dello stesso riquadro. */
export function shiftCard(list: readonly Card[], id: number, dir: -1 | 1): Card[] {
  const card = list.find((c) => c.id === id);
  if (!card) return [...list];
  const same = list.filter((c) => c.q === card.q);
  const other = same[same.findIndex((c) => c.id === id) + dir];
  if (!other) return [...list];
  return list.map((c) => (c.id === id ? other : c.id === other.id ? card : c));
}

export interface RiceRow extends RiceItem {
  /** null se i dati non bastano. */
  score: number | null;
  /** Campi non validi. */
  bad: ('reach' | 'confidence' | 'effort')[];
  /** Posizione in classifica (1 = primo), a pari merito stesso numero; null senza punteggio. */
  rank: number | null;
}

/** RICE = portata × impatto × fiducia / sforzo, con la fiducia come frazione. */
export function riceScore(reach: number, impact: number, confidencePct: number, effort: number): number {
  return (reach * impact * confidencePct) / 100 / effort;
}

/** Ordina per punteggio decrescente; le righe incomplete restano in fondo nell'ordine di inserimento. */
export function rankRice(items: readonly RiceItem[], parse: (text: string) => number | null): RiceRow[] {
  const rows: RiceRow[] = items.map((item) => {
    const reach = parse(item.reach);
    const conf = parse(item.confidence);
    const effort = parse(item.effort);
    const bad: RiceRow['bad'] = [];
    if (reach === null || reach < 0 || reach > 1e12) bad.push('reach');
    if (conf === null || conf < 0 || conf > 100) bad.push('confidence');
    if (effort === null || effort < 0.001 || effort > 1e9) bad.push('effort');
    const score = bad.length ? null : riceScore(reach!, item.impact, conf!, effort!);
    return { ...item, score, bad, rank: null };
  });
  // confronto arrotondato: due punteggi uguali a meno del rumore della virgola mobile sono pari merito
  const key = (s: number): number => Number(s.toPrecision(12));
  const scored = rows.filter((r) => r.score !== null).sort((a, b) => key(b.score!) - key(a.score!));
  scored.forEach((r, i) => {
    r.rank = i > 0 && key(scored[i - 1].score!) === key(r.score!) ? scored[i - 1].rank : i + 1;
  });
  return [...scored, ...rows.filter((r) => r.score === null)];
}

// ---------- esportazione ----------

/** Cella CSV; le celle che un foglio di calcolo leggerebbe come formula vengono disinnescate con un apice. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+([.,]\d+)?$/.test(value) ? "'" + value : value;
  return /[",;\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(rows: readonly (readonly string[])[], sep: ',' | ';'): string {
  return rows.map((r) => r.map(csvCell).join(sep)).join('\r\n') + '\r\n';
}

/** Testo da inserire in Markdown senza che cambi la formattazione. */
export function mdEscape(text: string): string {
  return text.replace(/[\\`*_[\]<>|#]/g, '\\$&').replace(/^([-+])/, '\\$1').replace(/^(\d+)\./, '$1\\.');
}

export function matrixMarkdown(title: string, list: readonly Card[], names: readonly string[]): string {
  const parts = [`# ${mdEscape(title)}`];
  for (const q of QUADRANTS) {
    const cards = list.filter((c) => c.q === q);
    if (q === UNSORTED && !cards.length) continue;
    parts.push(`## ${mdEscape(names[q])}`, cards.length ? cards.map((c) => `- ${mdEscape(c.title)}`).join('\n') : '-');
  }
  return parts.join('\n\n') + '\n';
}

export function tableMarkdown(title: string, rows: readonly (readonly string[])[]): string {
  const line = (r: readonly string[]): string => `| ${r.map(mdEscape).join(' | ')} |`;
  const [head, ...body] = rows;
  return [`# ${mdEscape(title)}`, '', line(head), `| ${head.map(() => '---').join(' | ')} |`, ...body.map(line)].join('\n') + '\n';
}

// ---------- disegno per il PNG ----------

export function xmlEscape(text: string): string {
  return text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** Spezza un testo in righe di al massimo `max` caratteri (le parole più lunghe si tagliano). */
export function wrap(text: string, max: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    let chars = Array.from(word);
    if (line && Array.from(line).length + 1 + chars.length <= max) {
      line += ' ' + word;
      continue;
    }
    if (line) out.push(line);
    while (chars.length > max) {
      out.push(chars.slice(0, max).join(''));
      chars = chars.slice(max);
    }
    line = chars.join('');
  }
  if (line) out.push(line);
  return out;
}

export interface Drawing {
  svg: string;
  width: number;
  height: number;
}

const FONT = 'font-family="Helvetica, Arial, sans-serif"';
const text = (x: number, y: number, s: string, size = 14, bold = false): string =>
  `<text x="${x}" y="${y}" ${FONT} font-size="${size}"${bold ? ' font-weight="bold"' : ''} fill="#111">${xmlEscape(s)}</text>`;
const box = (x: number, y: number, w: number, h: number, fill = 'none'): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#555"/>`;
const svgDoc = (width: number, height: number, body: string[]): Drawing => ({
  width,
  height,
  svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#fff"/>${body.join('')}</svg>`,
});

/** I quattro riquadri (più, sotto, le voci da sistemare). */
export function matrixSvg(title: string, list: readonly Card[], names: readonly string[]): Drawing {
  const W = 440;
  const linesOf = (q: Quadrant): string[] =>
    list.filter((c) => c.q === q).flatMap((c) => wrap(c.title, 50).map((l, i) => (i ? '   ' + l : '• ' + l)));
  const height = (lines: string[]): number => Math.max(160, 50 + lines.length * 19);
  const body = [text(20, 32, title, 20, true)];
  let y = 50;
  for (const row of [[0, 1], [2, 3]] as const) {
    const cells = row.map(linesOf);
    const h = Math.max(...cells.map(height));
    row.forEach((q, i) => {
      const x = 20 + i * W;
      body.push(box(x, y, W, h), text(x + 12, y + 24, names[q], 15, true));
      cells[i].forEach((l, n) => body.push(`<g transform="translate(${x + 12},${y + 50 + n * 19})">${text(0, 0, l)}</g>`));
    });
    y += h;
  }
  const rest = linesOf(UNSORTED);
  if (rest.length) {
    y += 16;
    const h = 50 + rest.length * 19;
    body.push(box(20, y, W * 2, h), text(32, y + 24, names[UNSORTED], 15, true));
    rest.forEach((l, n) => body.push(text(32, y + 50 + n * 19, l)));
    y += h;
  }
  return svgDoc(W * 2 + 40, y + 20, body);
}

/** Classifica RICE come tabella; la prima riga è l'intestazione, la seconda colonna il nome. */
export function tableSvg(title: string, rows: readonly (readonly string[])[]): Drawing {
  const widths = [50, 340, 100, 90, 90, 90, 100];
  const total = widths.reduce((a, b) => a + b, 0);
  const body = [text(20, 32, title, 20, true)];
  let y = 50;
  rows.forEach((r, n) => {
    const name = wrap(r[1], 40);
    const h = Math.max(1, name.length) * 19 + 12;
    body.push(box(20, y, total, h, n === 0 ? '#eee' : 'none'));
    let x = 20;
    r.forEach((cell, i) => {
      (i === 1 ? name : [cell]).forEach((l, k) => body.push(text(x + 8, y + 20 + k * 19, l, 14, n === 0)));
      x += widths[i];
    });
    y += h;
  });
  return svgDoc(total + 40, y + 20, body);
}
