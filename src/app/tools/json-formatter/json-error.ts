// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Che cosa non va, in parole chiare: chiave `jerr.<kind>` dei dizionari (json-error.i18n.ts). */
export type JsonProblem =
  | { kind: 'end' | 'string' | 'trailingComma' | 'missingComma' | 'missingColon' | 'missingKey' | 'singleQuote' | 'smartQuote' | 'comment' | 'escape' | 'extra' | 'unknown' }
  | { kind: 'word' | 'key' | 'text' | 'number' | 'char'; what: string };

const WORD = /[\p{L}\p{N}_$]/u;
const LITERALS = ['true', 'false', 'null'];
/** Valori di altri linguaggi che in JSON si scrivono diversamente. */
const FOREIGN = new Set(['none', 'nil', 'undefined', 'nan', 'infinity', 'yes', 'no']);

/** Vero se la parola sembra true, false o null scritti male (True, tru, nul). */
function nearLiteral(w: string): boolean {
  const l = w.toLowerCase();
  return FOREIGN.has(l) || LITERALS.some((x) => x === l || (l.length >= 2 && x.startsWith(l)));
}

/** Com'è il testo appena prima di `end`: contenitore aperto più interno, stringa aperta, ultimo segno e se la chiave ha già i due punti. */
function context(text: string, end: number) {
  const stack: { open: string; colon: boolean }[] = [];
  let inString = false;
  let last = '';
  for (let i = 0; i < end; i++) {
    const c = text[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') {
        inString = false;
        last = '"';
      }
      continue;
    }
    if (/\s/.test(c)) continue;
    if (c === '"') inString = true;
    else if (c === '{' || c === '[') stack.push({ open: c, colon: false });
    else if (c === '}' || c === ']') stack.pop();
    else if (c === ':' && stack.length) stack[stack.length - 1].colon = true;
    else if (c === ',' && stack.length) stack[stack.length - 1].colon = false;
    last = c;
  }
  return { inString, last, top: stack[stack.length - 1] };
}

/**
 * Spiega un errore di sintassi guardando il testo nel punto indicato, non il messaggio del motore (che è in inglese e cambia
 * da un browser all'altro). `position` può cadere sulla parola sbagliata o subito dopo, secondo il motore.
 */
export function explainJsonError(text: string, position: number | null): JsonProblem {
  if (position === null) return { kind: 'unknown' };
  let start = Math.min(position, text.length);
  // parola non tra virgolette: si risale al suo inizio, salvo che sia un valore giusto finito proprio lì
  if (!context(text, start).inString) {
    let s = start;
    while (s > 0 && WORD.test(text[s - 1])) s--;
    const before = text.slice(s, start);
    const done = !WORD.test(text[start] ?? ' ') && (LITERALS.includes(before) || /^(?:0|[1-9]\d*)$/.test(before));
    if (!done) start = s;
  }
  const ctx = context(text, start);
  if (ctx.inString) {
    if (text[start] === '\n' || text[start] === '\r' || start >= text.length) return { kind: 'string' };
    return /\\(?:u[\da-f]{0,4})?.?$/i.test(text.slice(Math.max(0, start - 6), start + 1)) ? { kind: 'escape' } : { kind: 'unknown' };
  }
  const c = text[start];
  if (c === undefined || text.slice(start).trim() === '') return { kind: 'end' };
  if (c === "'" || c === '`') return { kind: 'singleQuote' };
  if ('“”„«»‘’'.includes(c)) return { kind: 'smartQuote' };
  if (c === '/' || (c === '#' && !ctx.top)) return { kind: 'comment' };
  if (!ctx.top && ctx.last !== '') return { kind: 'extra' };
  const inKey = ctx.top?.open === '{' && !ctx.top.colon;
  if (c === '}' || c === ']') {
    if (ctx.last === ',') return { kind: 'trailingComma' };
    if (inKey && ctx.last === '"') return { kind: 'missingColon' };
    return { kind: 'char', what: c };
  }
  const afterValue = ctx.last !== '' && !'{[,:'.includes(ctx.last);
  if (afterValue) {
    if (inKey) return { kind: 'missingColon' };
    if (c !== ':') return { kind: 'missingComma' };
  }
  if (WORD.test(c)) {
    const word = /^[\p{L}\p{N}_$]+/u.exec(text.slice(start))![0];
    const what = word.length > 24 ? word.slice(0, 24) + '…' : word;
    if (inKey) return { kind: 'key', what };
    if (/^\d/.test(word)) return { kind: 'number', what };
    return { kind: nearLiteral(word) ? 'word' : 'text', what };
  }
  if (inKey) return { kind: 'missingKey' };
  if ('+-.'.includes(c)) return { kind: 'number', what: /^[^\s,\]}]{1,24}/.exec(text.slice(start))![0] };
  return { kind: 'char', what: c };
}
