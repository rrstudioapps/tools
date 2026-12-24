// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Traduzione testo ↔ braille Unicode a sei punti, non contratto: italiano e Unified English Braille grado 1.
// Segni confrontati con le tabelle di liblouis (it-it-comp6.utb, en-ueb-chardefs.uti).

export type BrailleLang = 'it' | 'en';
export const BRAILLE_LANGS: readonly BrailleLang[] = ['it', 'en'];
export const MAX_INPUT = 5000;

/** Celle Unicode da numeri di punto: "46-134" sono due celle (punti 4 6, poi 1 3 4). */
export function cells(dots: string): string {
  return dots
    .split('-')
    .map((cell) => String.fromCodePoint(0x2800 + [...cell].reduce((mask, d) => mask | (1 << (Number(d) - 1)), 0)))
    .join('');
}

const LETTERS = '1 12 14 145 15 124 1245 125 24 245 13 123 134 1345 135 1234 12345 1235 234 2345 136 1236 2456 1346 13456 1356'.split(' ');
const LETTER_CELL = new Map<string, string>(LETTERS.map((dots, i) => [String.fromCharCode(97 + i), cells(dots)]));
const CELL_LETTER = new Map<string, string>([...LETTER_CELL].map(([letter, cell]) => [cell, letter]));
/** Cifre 1-9 e 0: le celle delle lettere a-j. */
const DIGIT_CELL = new Map<string, string>([...'1234567890'].map((d, i) => [d, cells(LETTERS[i])]));
const CELL_DIGIT = new Map<string, string>([...DIGIT_CELL].map(([d, cell]) => [cell, d]));

const NUMBER = cells('3456');

interface Table {
  /** Segno di maiuscola (una lettera); raddoppiato vale per la parola. */
  capital: string;
  /** Segno che, dopo un numero, dice che a-j sono lettere. */
  letterSign: string;
  decimalComma: string;
  thousandsDot: string;
  /** Lettere accentate con una cella propria. */
  accents: ReadonlyMap<string, string>;
  /** Punteggiatura e simboli: carattere → celle. */
  symbols: ReadonlyMap<string, string>;
}

const table = (entries: Record<string, string>): ReadonlyMap<string, string> => new Map(Object.entries(entries).map(([ch, dots]) => [ch, cells(dots)]));

const CAPS_END = cells('6-3');

const IT: Table = {
  capital: cells('46'),
  letterSign: cells('456'),
  decimalComma: cells('2'),
  thousandsDot: cells('3'),
  accents: table({ à: '12356', è: '2346', é: '123456', ì: '34', ò: '346', ù: '23456' }),
  symbols: table({
    ',': '2', ';': '23', ':': '25', '.': '256', '?': '26', '!': '235', "'": '3', '’': '3', '‘': '3', '-': '36', '–': '36-36', '—': '456-36', '…': '3-3-3',
    '“': '236', '”': '356', '«': '236', '»': '356', '"': '236', '(': '26', ')': '35', '[': '12356', ']': '23456', '{': '12346', '}': '13456',
    '/': '34', '\\': '16', '*': '35', '+': '235', '=': '2356', '<': '126', '>': '345', '°': '356', '%': '3456-356', '‰': '3456-356-356',
    '&': '5-12346', '@': '345', '#': '3456', _: '456', '€': '45-15', $: '45-234', '£': '45-123', '©': '5-14',
  }),
};

const EN: Table = {
  capital: cells('6'),
  letterSign: cells('56'),
  decimalComma: cells('2'),
  thousandsDot: cells('256'),
  accents: new Map(),
  symbols: table({
    ',': '2', ';': '23', ':': '25', '.': '256', '!': '235', '?': '236', "'": '3', '’': '3', '‘': '3', '-': '36', '–': '6-36', '—': '6-36', '―': '5-6-36',
    '…': '256-256-256', '“': '236', '”': '356', '"': '6-2356', '«': '456-236', '»': '456-356', '(': '5-126', ')': '5-345', '[': '46-126', ']': '46-345',
    '{': '456-126', '}': '456-345', '/': '456-34', '\\': '456-16', '*': '5-35', '+': '5-235', '=': '5-2356', '−': '5-36', '×': '5-236', '÷': '5-34',
    '<': '4-126', '>': '4-345', '%': '46-356', '&': '4-12346', '@': '4-1', '#': '456-1456', _: '46-36', '€': '4-15', $: '4-234', '£': '4-123',
    '¥': '4-13456', '¢': '4-14', '°': '45-245', '©': '45-14', '®': '45-1235', '™': '45-2345', '§': '45-234', '¶': '45-1234',
  }),
};

const TABLES: Record<BrailleLang, Table> = { it: IT, en: EN };

/** Indicatori di accento UEB (diacritico combinante → celle da mettere prima della lettera). */
const UEB_ACCENTS = table({
  '\u0300': '45-16', '\u0301': '45-34', '\u0302': '45-146', '\u0303': '45-12456', '\u0308': '45-25', '\u030a': '45-1246', '\u030c': '45-346', '\u0327': '45-12346',
});

export interface BrailleResult {
  text: string;
  /** Caratteri (o celle) senza corrispondenza, lasciati come sono; senza ripetizioni. */
  unknown: string[];
}

const isLetter = (ch: string): boolean => /\p{L}/u.test(ch);
const isUpper = (ch: string): boolean => ch !== ch.toLowerCase() && ch === ch.toUpperCase();
const isDigit = (ch: string | undefined): boolean => ch !== undefined && ch >= '0' && ch <= '9';

/** Celle di una lettera minuscola, o null se non è prevista. */
function letterCells(lower: string, lang: BrailleLang): string | null {
  const own = LETTER_CELL.get(lower) ?? TABLES[lang].accents.get(lower);
  if (own || lang === 'it') return own ?? null;
  const [base, mark, ...rest] = lower.normalize('NFD');
  const indicator = UEB_ACCENTS.get(mark);
  const cell = LETTER_CELL.get(base);
  return indicator && cell && rest.length === 0 ? indicator + cell : null;
}

function encodeWord(word: string, lang: BrailleLang, unknown: Set<string>): string {
  const t = TABLES[lang];
  const chars = [...word];
  let out = '';
  let numeric = false;
  let capsWord = false;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (isDigit(ch)) {
      if (!numeric) out += NUMBER;
      numeric = true;
      capsWord = false;
      out += DIGIT_CELL.get(ch)!;
      continue;
    }
    if (numeric && (ch === ',' || ch === '.') && isDigit(chars[i + 1])) {
      out += ch === ',' ? t.decimalComma : t.thousandsDot;
      continue;
    }
    const afterNumber = numeric || (i > 1 && (chars[i - 1] === ',' || chars[i - 1] === '.') && isDigit(chars[i - 2]));
    numeric = false;
    if (isLetter(ch)) {
      const lower = ch.toLowerCase();
      const cell = letterCells(lower, lang);
      if (!cell) {
        unknown.add(ch);
        out += ch;
        capsWord = false;
        continue;
      }
      if (isUpper(ch)) {
        if (!capsWord) {
          const next = chars[i + 1];
          capsWord = next !== undefined && isUpper(next);
          out += capsWord ? t.capital + t.capital : t.capital;
        }
      } else {
        if (capsWord) out += CAPS_END;
        capsWord = false;
        if (afterNumber && lower >= 'a' && lower <= 'j') out += t.letterSign;
      }
      out += cell;
      continue;
    }
    capsWord = false;
    let symbol = t.symbols.get(ch);
    // Virgolette dritte: aprono all'inizio della parola o dopo una parentesi o un trattino, altrimenti chiudono.
    if (ch === '"') symbol = cells(i === 0 || '([{-–—'.includes(chars[i - 1]) ? '236' : '356');
    if (symbol === undefined) {
      unknown.add(ch);
      out += ch;
    } else out += symbol;
  }
  return out;
}

/** Testo → braille; spazi e a capo restano come sono. */
export function toBraille(text: string, lang: BrailleLang): BrailleResult {
  const unknown = new Set<string>();
  const out = text
    .slice(0, MAX_INPUT)
    .normalize('NFC')
    .replace(/\S+/g, (word) => encodeWord(word, lang, unknown));
  return { text: out, unknown: [...unknown] };
}

/** Celle → simbolo nella lettura inversa; a parità di celle vale il segno scelto qui. */
function reverseSymbols(lang: BrailleLang): Map<string, string> {
  const map = new Map<string, string>();
  for (const [ch, seq] of TABLES[lang].symbols) if (!map.has(seq)) map.set(seq, ch);
  if (lang === 'en') {
    map.set(cells('236'), '?');
    map.set(cells('356'), '"');
    map.set(cells('6-36'), '–');
  }
  return map;
}

const REVERSE: Record<BrailleLang, Map<string, string>> = { it: reverseSymbols('it'), en: reverseSymbols('en') };

function decodeWord(word: string, lang: BrailleLang, unknown: Set<string>, open: { quotes: number; parens: number }): string {
  const t = TABLES[lang];
  const symbols = REVERSE[lang];
  const accents = new Map([...t.accents].map(([ch, cell]) => [cell, ch]));
  const s = [...word];
  let out = '';
  let numeric = false;
  let caps: 'none' | 'one' | 'word' = 'none';
  let accent = '';
  const letter = (ch: string) => {
    out += ((caps === 'none' ? ch : ch.toUpperCase()) + accent).normalize('NFC');
    if (caps === 'one') caps = 'none';
    accent = '';
  };
  const symbol = (ch: string) => {
    out += ch;
    caps = 'none';
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (numeric) {
      const digit = CELL_DIGIT.get(c);
      if (digit !== undefined) {
        out += digit;
        continue;
      }
      if ((c === t.decimalComma || c === t.thousandsDot) && CELL_DIGIT.has(s[i + 1])) {
        out += c === t.decimalComma ? ',' : '.';
        continue;
      }
      numeric = false;
      if (c === t.letterSign && CELL_LETTER.has(s[i + 1])) continue;
    }
    if (c === NUMBER && CELL_DIGIT.has(s[i + 1])) {
      numeric = true;
      caps = 'none';
      continue;
    }
    const pair = c + (s[i + 1] ?? '');
    if (pair === CAPS_END) {
      caps = 'none';
      i++;
      continue;
    }
    // Indicatore di grado 1 UEB davanti a una lettera: non si scrive.
    if (lang === 'en' && c === t.letterSign && CELL_LETTER.has(s[i + 1])) continue;
    if (lang === 'en') {
      const mark = [...UEB_ACCENTS].find(([, seq]) => seq === pair);
      if (mark && CELL_LETTER.has(s[i + 2])) {
        accent = mark[0];
        i++;
        continue;
      }
    }
    // Simboli di più celle, dal più lungo.
    let long = 0;
    for (let n = Math.min(3, s.length - i); n > 1 && !long; n--) {
      const found = symbols.get(s.slice(i, i + n).join(''));
      if (found !== undefined) {
        symbol(found);
        long = n;
      }
    }
    if (long) {
      i += long - 1;
      continue;
    }
    if (c === t.capital && i + 1 < s.length) {
      if (s[i + 1] === t.capital) {
        caps = 'word';
        i++;
      } else caps = 'one';
      continue;
    }
    const plain = CELL_LETTER.get(c);
    if (plain !== undefined) {
      letter(plain);
      continue;
    }
    const accented = accents.get(c);
    // In italiano i punti 3 4 sono «ì» solo in fine di parola dopo una lettera, altrimenti la barra.
    const slash = accented === 'ì' && !(isLetter(out.slice(-1)) && !CELL_LETTER.has(s[i + 1]) && s[i + 1] !== NUMBER);
    if (accented !== undefined && !slash) {
      letter(accented);
      continue;
    }
    let found = symbols.get(c);
    if (c === cells('236') && i === 0 && s.length > 1) {
      open.quotes++;
      found = lang === 'it' ? '"' : '“';
    } else if (c === cells('356') && open.quotes > 0) {
      open.quotes--;
      found = lang === 'it' ? '"' : '”';
    } else if (lang === 'it') {
      if (c === cells('356')) found = '°';
      // «?» e «(» hanno le stesse celle: la parentesi sta all'inizio della parola.
      if (c === cells('26')) found = i === 0 && s.length > 1 ? '(' : '?';
      if (found === '(') open.parens++;
      if (c === cells('35')) found = open.parens > 0 ? ')' : '*';
      if (found === ')') open.parens--;
      // «@» e «>» condividono le celle: da solo è il maggiore, attaccato ad altro è la chiocciola.
      if (c === cells('345')) found = s.length > 1 ? '@' : '>';
      if (c === cells('235')) found = out === '' && s.length > 1 ? '+' : '!';
    }
    if (found !== undefined) symbol(found);
    else {
      if (c !== t.capital) unknown.add(c);
      symbol(c);
    }
  }
  return out;
}

/** Braille → testo; la cella vuota (U+2800) vale come spazio, il resto che non è braille passa com'è. */
export function fromBraille(braille: string, lang: BrailleLang): BrailleResult {
  const unknown = new Set<string>();
  const open = { quotes: 0, parens: 0 };
  const out = braille
    .slice(0, MAX_INPUT)
    .replace(/\u2800/g, ' ')
    .replace(/[\u2801-\u28ff]+/g, (word) => decodeWord(word, lang, unknown, open));
  return { text: out, unknown: [...unknown] };
}

// ---------- SVG ----------

/** Misure in millimetri di una stampa a grandezza reale. */
const DOT_GAP = 2.5;
const CELL_WIDTH = 6;
const LINE_HEIGHT = 10;
const DOT_RADIUS = 0.75;
const MARGIN = 5;
export const MIN_CELLS = 10;
export const MAX_CELLS = 40;
export const MAX_SVG_CELLS = 3000;

/** Manda a capo sugli spazi; le parole più lunghe della riga si spezzano. */
export function wrapCells(braille: string, width: number): string[] {
  const rows: string[] = [];
  for (const line of braille.split(/\r?\n/)) {
    let row: string[] = [];
    for (const word of line.split(/[ \t\u2800]+/).filter(Boolean)) {
      let rest = [...word];
      if (row.length > 0 && row.length + 1 + rest.length > width) {
        rows.push(row.join(''));
        row = [];
      }
      if (row.length > 0) row.push(' ');
      while (row.length + rest.length > width) {
        rows.push(row.concat(rest.slice(0, width - row.length)).join(''));
        rest = rest.slice(width - row.length);
        row = [];
      }
      row = row.concat(rest);
    }
    rows.push(row.join(''));
  }
  return rows;
}

export interface BrailleDrawing {
  /** Dimensioni in millimetri (e unità del viewBox). */
  width: number;
  height: number;
  /** Punti in rilievo e punti vuoti, come percorsi SVG. */
  dots: string;
  empty: string;
  truncated: boolean;
}

const circle = (x: number, y: number, r: number): string => `M${+(x - r).toFixed(2)} ${+y.toFixed(2)}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;

/** Disegno dei punti; null se non c'è nessuna cella. I caratteri non braille lasciano uno spazio. */
export function drawBraille(braille: string, cellsPerLine: number): BrailleDrawing | null {
  const width = Math.min(MAX_CELLS, Math.max(MIN_CELLS, Math.trunc(cellsPerLine) || MIN_CELLS));
  if (!/[\u2801-\u28ff]/.test(braille)) return null;
  const rows = wrapCells(braille, width);
  while (rows.at(-1) === '') rows.pop();
  let dots = '';
  let empty = '';
  let count = 0;
  let used = 0;
  let truncated = false;
  for (const [r, row] of rows.entries()) {
    const chars = [...row];
    if (count + chars.length > MAX_SVG_CELLS) {
      truncated = true;
      break;
    }
    count += chars.length;
    used = r + 1;
    for (const [c, ch] of chars.entries()) {
      const code = ch.codePointAt(0)! - 0x2800;
      if (code < 0 || code > 0xff) continue;
      for (let bit = 0; bit < 6; bit++) {
        const x = MARGIN + c * CELL_WIDTH + (bit > 2 ? DOT_GAP : 0) + DOT_RADIUS;
        const y = MARGIN + r * LINE_HEIGHT + (bit % 3) * DOT_GAP + DOT_RADIUS;
        if (code & (1 << bit)) dots += circle(x, y, DOT_RADIUS);
        else empty += circle(x, y, 0.2);
      }
    }
  }
  return {
    width: MARGIN * 2 + width * CELL_WIDTH,
    height: MARGIN * 2 + Math.max(1, used) * LINE_HEIGHT,
    dots,
    empty,
    truncated,
  };
}

/** File SVG completo (nero su bianco), in millimetri. */
export function brailleSvg(drawing: BrailleDrawing, showEmpty: boolean, scale: number): string {
  const { width, height, dots, empty } = drawing;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}mm" height="${height * scale}mm" viewBox="0 0 ${width} ${height}">` +
    `<rect width="${width}" height="${height}" fill="#fff"/><path fill="#000" d="${dots}"/>` +
    (showEmpty ? `<path fill="#999" d="${empty}"/>` : '') +
    '</svg>'
  );
}
