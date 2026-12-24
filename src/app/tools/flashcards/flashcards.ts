// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Carte di studio: lettura del mazzo, scatole di Leitner, controllo della risposta, disposizione di stampa e file. */

export const MAX_TEXT = 100_000;
export const MAX_CARDS = 1000;
export const MAX_SIDE = 500;
export const BOXES = 5;
export const PER_PAGE = 8;
const COLS = 2;

export type Separator = 'auto' | 'tab' | 'semicolon' | 'comma';

export interface Card {
  front: string;
  back: string;
}

export interface Deck {
  cards: Card[];
  /** Righe senza fronte o senza retro. */
  skipped: number;
  /** Lati accorciati perché oltre il limite. */
  truncated: number;
  /** Carte oltre il limite, ignorate. */
  dropped: number;
}

/** Scelta automatica: tabulazione, altrimenti punto e virgola, altrimenti virgola (guardando le prime 20 righe). */
export function detectSeparator(text: string): string {
  const head = text.split('\n', 20);
  const count = (c: string) => head.filter((l) => l.includes(c)).length;
  if (count('\t') > 0) return '\t';
  const semi = count(';');
  return semi > 0 && semi >= count(',') / 2 ? ';' : ',';
}

/** Righe e campi alla maniera del CSV: le virgolette all'inizio di un campo proteggono separatori e a capo. */
export function parseRows(text: string, sep: string): string[][] {
  const src = text.replace(/\r\n?/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (src[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && field.trim() === '' && closesQuote(src, i + 1, sep)) {
      field = '';
      quoted = true;
    } else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  rows.push(row);
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** Vero se c'è una virgoletta di chiusura seguita da separatore, a capo o fine: altrimenti la virgoletta è testo. */
function closesQuote(src: string, from: number, sep: string): boolean {
  for (let j = src.indexOf('"', from); j >= 0; j = src.indexOf('"', j + 1)) {
    if (src[j + 1] === '"') {
      j++;
      continue;
    }
    let k = j + 1;
    while (src[k] === ' ') k++;
    return k >= src.length || src[k] === sep || src[k] === '\n';
  }
  return false;
}

export function parseDeck(text: string, separator: Separator, header: boolean): Deck {
  const source = text.slice(0, MAX_TEXT).replace(/^\uFEFF/, '');
  const sep = separator === 'tab' ? '\t' : separator === 'semicolon' ? ';' : separator === 'comma' ? ',' : detectSeparator(source);
  const rows = parseRows(source, sep).slice(header ? 1 : 0);
  const deck: Deck = { cards: [], skipped: 0, truncated: 0, dropped: 0 };
  const glue = sep === '\t' ? ' ' : `${sep} `;
  const cut = (s: string) => {
    if (s.length <= MAX_SIDE) return s;
    deck.truncated++;
    return s.slice(0, MAX_SIDE);
  };
  for (const [first, ...rest] of rows) {
    const front = first.trim();
    const back = rest.map((f) => f.trim()).filter(Boolean).join(glue);
    if (!front || !back) deck.skipped++;
    else if (deck.cards.length >= MAX_CARDS) deck.dropped++;
    else deck.cards.push({ front: cut(front), back: cut(back) });
  }
  return deck;
}

/** Mazzo in testo con tabulazioni, rileggibile da `parseDeck` con separatore `tab`. */
export function toTsv(cards: readonly Card[]): string {
  const cell = (s: string) => (/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return cards.map((c) => `${cell(c.front)}\t${cell(c.back)}`).join('\n');
}

export const cardKey = (c: Card): string => JSON.stringify([c.front, c.back]);

export interface Session {
  /** Scatola (1-5) di ogni carta. */
  boxes: number[];
  /** Giro in corso, da 1. */
  round: number;
  /** Carte del giro, per indice. */
  queue: number[];
  pos: number;
}

/** La scatola n si ripassa ogni 2^(n-1) giri: 1, 2, 4, 8, 16. */
export function isDue(box: number, round: number): boolean {
  return round % 2 ** (box - 1) === 0;
}

export function shuffle<T>(items: readonly T[], rnd: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Primo giro da `from` in poi che ha almeno una carta, in ordine di scatola (le più difficili prima) o mescolate. */
function fillRound(boxes: number[], from: number, rnd: (() => number) | null): Session {
  let round = from;
  let due: number[] = [];
  if (boxes.length > 0) {
    for (;;) {
      due = boxes.map((_, i) => i).filter((i) => isDue(boxes[i], round));
      if (due.length > 0) break;
      round++;
    }
  }
  const queue = rnd ? shuffle(due, rnd) : due.sort((a, b) => boxes[a] - boxes[b] || a - b);
  return { boxes, round, queue, pos: 0 };
}

export function startSession(boxes: readonly number[], round: number, rnd: (() => number) | null): Session {
  return fillRound(boxes.map(clampBox), Math.max(1, Math.floor(round) || 1), rnd);
}

/** Segna la carta corrente: giusta sale di una scatola, sbagliata torna nella prima. A giro finito parte il successivo. */
export function answer(s: Session, correct: boolean, rnd: (() => number) | null): Session {
  const card = s.queue[s.pos];
  if (card === undefined) return s;
  const boxes = [...s.boxes];
  boxes[card] = correct ? Math.min(BOXES, boxes[card] + 1) : 1;
  if (s.pos + 1 < s.queue.length) return { ...s, boxes, pos: s.pos + 1 };
  return fillRound(boxes, s.round + 1, rnd);
}

export function boxCounts(boxes: readonly number[]): number[] {
  const out = new Array<number>(BOXES).fill(0);
  for (const b of boxes) out[clampBox(b) - 1]++;
  return out;
}

function clampBox(box: number): number {
  return Math.min(BOXES, Math.max(1, Math.floor(box) || 1));
}

export type Verdict = 'exact' | 'accents' | 'wrong';

const normalize = (s: string) =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(?<=.)[.!?;:,]+$/, '')
    .trim();
const bare = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '');

/** Confronta la risposta scritta con quella attesa; «a / b» o «a | b» accetta anche una sola delle alternative. */
export function checkAnswer(expected: string, given: string): Verdict {
  const typed = normalize(given);
  if (!typed) return 'wrong';
  const options = [expected, ...expected.split(/\s+\/\s+|\s*\|\s*/)].map(normalize).filter(Boolean);
  if (options.includes(typed)) return 'exact';
  return options.some((o) => bare(o) === bare(typed)) ? 'accents' : 'wrong';
}

export type Flip = 'long' | 'short';

export interface Sheet {
  side: 'front' | 'back';
  /** 8 caselle in ordine di lettura; `null` = vuota. */
  cells: (string | null)[];
}

/**
 * Fogli per la stampa fronte-retro, alternati fronte e retro. Il retro è specchiato: in orizzontale se il foglio si gira
 * sul lato lungo, in verticale se sul lato corto, così ogni risposta cade dietro la sua domanda.
 */
export function printSheets(cards: readonly Card[], flip: Flip): Sheet[] {
  const rows = PER_PAGE / COLS;
  const sheets: Sheet[] = [];
  for (let start = 0; start < cards.length; start += PER_PAGE) {
    const page = cards.slice(start, start + PER_PAGE);
    const front: (string | null)[] = new Array(PER_PAGE).fill(null);
    const back: (string | null)[] = new Array(PER_PAGE).fill(null);
    page.forEach((c, i) => {
      const r = Math.floor(i / COLS);
      const col = i % COLS;
      front[i] = c.front;
      back[flip === 'long' ? r * COLS + (COLS - 1 - col) : (rows - 1 - r) * COLS + col] = c.back;
    });
    sheets.push({ side: 'front', cells: front }, { side: 'back', cells: back });
  }
  return sheets;
}

const FILE_APP = 'rrstudio-flashcards';

export interface DeckFile {
  cards: Card[];
  boxes: number[];
  round: number;
}

export function toDeckFile(d: DeckFile): string {
  return JSON.stringify(
    { app: FILE_APP, version: 1, round: d.round, cards: d.cards.map((c, i) => ({ front: c.front, back: c.back, box: clampBox(d.boxes[i]) })) },
    null,
    2,
  );
}

/** Legge un file salvato; `null` se non è un mazzo valido. */
export function fromDeckFile(json: string): DeckFile | null {
  let data: unknown;
  try {
    data = JSON.parse(json.replace(/^\uFEFF/, ''));
  } catch {
    return null;
  }
  const o = data as { app?: unknown; version?: unknown; round?: unknown; cards?: unknown } | null;
  if (!o || o.app !== FILE_APP || o.version !== 1 || !Array.isArray(o.cards)) return null;
  const out: DeckFile = { cards: [], boxes: [], round: typeof o.round === 'number' && o.round >= 1 && o.round <= 1e9 ? Math.floor(o.round) : 1 };
  for (const item of o.cards.slice(0, MAX_CARDS)) {
    const c = item as { front?: unknown; back?: unknown; box?: unknown } | null;
    if (!c || typeof c.front !== 'string' || typeof c.back !== 'string') return null;
    const front = c.front.trim().slice(0, MAX_SIDE);
    const back = c.back.trim().slice(0, MAX_SIDE);
    if (!front || !back) continue;
    out.cards.push({ front, back });
    out.boxes.push(clampBox(Number(c.box)));
  }
  return out.cards.length ? out : null;
}
