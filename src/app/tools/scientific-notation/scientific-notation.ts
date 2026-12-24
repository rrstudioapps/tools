// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Numeri decimali esatti (cifre in stringa e BigInt): notazioni, cifre significative e operazioni senza virgola mobile.

export type Lang = 'it' | 'en';
export type Op = 'add' | 'sub' | 'mul' | 'div';

/**
 * Valore = (neg ? -1 : 1) × digits × 10^exp. `digits` contiene le sole cifre significative (senza zeri iniziali);
 * per lo zero è «0». Gli zeri finali fanno parte di `digits` quando sono significativi.
 */
export interface Dec {
  neg: boolean;
  digits: string;
  exp: number;
}

export const MAX_DIGITS = 100;
export const MAX_EXP = 1000;
export const MAX_SIG = 50;
/** Cifre calcolate per una divisione che non termina: più di quante se ne possano chiedere arrotondando. */
export const DIV_DIGITS = MAX_DIGITS + 1;
/** Cifre mostrate del quoziente prima dell’arrotondamento. */
export const SHOWN_DIGITS = 30;

export type ParseError = 'empty' | 'format' | 'digits' | 'exp';
export type Parsed = { ok: true; value: Dec; ambiguous: boolean } | { ok: false; error: ParseError };

/** Prefissi SI dal quecto (10^-30) al quetta (10^30), di tre in tre. */
export const SI_PREFIXES: Record<number, string> = {
  [-30]: 'q', [-27]: 'r', [-24]: 'y', [-21]: 'z', [-18]: 'a', [-15]: 'f', [-12]: 'p', [-9]: 'n', [-6]: 'µ', [-3]: 'm',
  0: '', 3: 'k', 6: 'M', 9: 'G', 12: 'T', 15: 'P', 18: 'E', 21: 'Z', 24: 'Y', 27: 'R', 30: 'Q',
};

const PREFIX_EXP = new Map<string, number>([
  ...Object.entries(SI_PREFIXES).filter(([, p]) => p !== '').map(([e, p]): [string, number] => [p, Number(e)]),
  ['u', -6],
  ['μ', -6], // lettera greca mu, diversa dal segno «micro»
]);

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** Separa parte intera e decimale con le stesse regole di `parseDecimal` (virgola o punto, migliaia). */
function splitMantissa(v: string, lang: Lang): { int: string; frac: string; point: boolean } | null {
  if (!/^[\d.,]+$/.test(v) || !/\d/.test(v)) return null;
  const dec = lang === 'it' ? ',' : '.';
  const grp = lang === 'it' ? '.' : ',';
  const lastDec = v.lastIndexOf(dec);
  const lastGrp = v.lastIndexOf(grp);
  const grouped = (s: string, sep: string): boolean => new RegExp(`^[1-9]\\d{0,2}(\\${sep}\\d{3})+$`).test(s);
  if (lastDec >= 0 && lastGrp >= 0) {
    const at = Math.max(lastDec, lastGrp);
    const sd = v[at];
    const sg = sd === ',' ? '.' : ',';
    const ip = v.slice(0, at);
    if (v.split(sd).length !== 2 || !grouped(ip, sg)) return null;
    return { int: ip.split(sg).join(''), frac: v.slice(at + 1), point: true };
  }
  if (lastDec >= 0) {
    if (v.indexOf(dec) === lastDec) return { int: v.slice(0, lastDec), frac: v.slice(lastDec + 1), point: true };
    return null;
  }
  if (lastGrp >= 0) {
    if (grouped(v, grp)) return { int: v.split(grp).join(''), frac: '', point: false };
    if (v.indexOf(grp) !== lastGrp) return null;
    return { int: v.slice(0, lastGrp), frac: v.slice(lastGrp + 1), point: true };
  }
  return { int: v, frac: '', point: false };
}

/**
 * Testo → numero. Accetta «1234,5», «6,02e23», «6,02 × 10^23», «6,02·10²³» e un prefisso SI finale («4,7k», «100 n»).
 * Gli zeri finali di un intero senza virgola (1500) sono considerati non significativi: `ambiguous` lo segnala.
 */
export function parseNumber(input: string, lang: Lang): Parsed {
  let v = input.replace(/[\s'’_]/g, '').replace(/[−–]/g, '-');
  if (v === '') return { ok: false, error: 'empty' };
  if (v.length > 2 * MAX_DIGITS) return { ok: false, error: 'digits' };
  v = v.replace(/⁻/g, '-').replace(/⁺/g, '+').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (s) => '^' + [...s].map((c) => SUPER.indexOf(c)).join(''));
  v = v.replace(/-\^/g, '^-').replace(/\+\^/g, '^+');

  let exp = 0;
  const pow = v.match(/^(.*?)(?:[×xX*·⋅]10)\^([+-]?\d+)$/);
  const bare = v.match(/^([+-]?)10\^([+-]?\d+)$/);
  const e = v.match(/^(.*?)[eE]([+-]?\d+)$/);
  if (bare) {
    v = bare[1] + '1';
    exp = Number(bare[2]);
  } else if (pow) {
    v = pow[1];
    exp = Number(pow[2]);
  } else if (e) {
    v = e[1];
    exp = Number(e[2]);
  } else {
    const prefix = PREFIX_EXP.get(v.slice(-1));
    if (prefix !== undefined) {
      v = v.slice(0, -1);
      exp = prefix;
    }
  }
  const neg = v.startsWith('-');
  if (v[0] === '-' || v[0] === '+') v = v.slice(1);
  const m = splitMantissa(v, lang);
  if (!m) return { ok: false, error: 'format' };
  let digits = (m.int + m.frac).replace(/^0+/, '');
  exp -= m.frac.length;
  let ambiguous = false;
  if (digits === '') digits = '0';
  else if (!m.point) {
    const trimmed = digits.replace(/0+$/, '');
    ambiguous = trimmed !== digits;
    exp += digits.length - trimmed.length;
    digits = trimmed;
  }
  if (digits.length > MAX_DIGITS) return { ok: false, error: 'digits' };
  if (Math.abs(exp) > MAX_EXP || Math.abs(exp + digits.length - 1) > MAX_EXP) return { ok: false, error: 'exp' };
  return { ok: true, value: { neg: neg && digits !== '0', digits, exp }, ambiguous };
}

export const isZero = (d: Dec): boolean => d.digits === '0';

/** Esponente della prima cifra significativa (ordine di grandezza). */
export const order = (d: Dec): number => (isZero(d) ? 0 : d.exp + d.digits.length - 1);

/** Arrotonda alla posizione 10^place (metà lontano dallo zero). Se non ci sono cifre da togliere, aggiunge zeri. */
export function roundAtPlace(d: Dec, place: number): Dec {
  if (isZero(d)) return { neg: false, digits: '0', exp: place };
  const drop = place - d.exp;
  if (drop <= 0) return { neg: d.neg, digits: d.digits + '0'.repeat(-drop), exp: place };
  const keep = d.digits.length - drop;
  const up = keep >= 0 && d.digits[keep] >= '5';
  const head = keep > 0 ? d.digits.slice(0, keep) : '0';
  const digits = String(BigInt(head) + (up ? 1n : 0n));
  return { neg: d.neg && digits !== '0', digits, exp: place };
}

/** Arrotonda (o completa con zeri) a `n` cifre significative. */
export function roundSig(d: Dec, n: number): Dec {
  if (isZero(d)) return d;
  const r = roundAtPlace(d, order(d) - n + 1);
  // 9,96 a due cifre diventa «100» × 10^-1: si scarta lo zero in più
  return r.digits.length > n ? { neg: r.neg, digits: r.digits.slice(0, n), exp: r.exp + r.digits.length - n } : r;
}

/** Tronca (senza arrotondare) alle prime `n` cifre. */
export function truncate(d: Dec, n: number): Dec {
  const extra = d.digits.length - n;
  return extra > 0 ? { neg: d.neg, digits: d.digits.slice(0, n), exp: d.exp + extra } : d;
}

/** Toglie gli zeri finali (risultato esatto, senza informazione sulle cifre significative). */
function normalize(neg: boolean, coef: bigint, exp: number): Dec {
  if (coef === 0n) return { neg: false, digits: '0', exp: 0 };
  const all = String(coef < 0n ? -coef : coef);
  const digits = all.replace(/0+$/, '');
  return { neg: neg !== coef < 0n, digits, exp: exp + all.length - digits.length };
}

const coefficient = (d: Dec, exp: number): bigint => BigInt(d.digits) * 10n ** BigInt(d.exp - exp) * (d.neg ? -1n : 1n);

export type Computed =
  | { ok: true; exact: Dec; truncated: boolean; rounded: Dec; rule: 'sig' | 'place' | 'zero'; sig: number; place: number }
  | { ok: false; error: 'divZero' };

/**
 * Operazione esatta più il risultato secondo le regole delle cifre significative: per × e ÷ tante cifre quante
 * il dato che ne ha meno; per + e − fino alla posizione dell'ultima cifra del dato meno preciso.
 */
export function compute(a: Dec, op: Op, b: Dec): Computed {
  if (op === 'add' || op === 'sub') {
    const exp = Math.min(a.exp, b.exp);
    const sum = coefficient(a, exp) + (op === 'add' ? 1n : -1n) * coefficient(b, exp);
    const exact = normalize(false, sum, exp);
    const place = Math.max(a.exp, b.exp);
    const rounded = roundAtPlace(exact, place);
    return { ok: true, exact, truncated: false, rounded, rule: 'place', sig: rounded.digits.length, place };
  }
  if (op === 'div' && isZero(b)) return { ok: false, error: 'divZero' };
  const neg = a.neg !== b.neg;
  let exact: Dec;
  let truncated = false;
  if (op === 'mul') exact = normalize(neg, BigInt(a.digits) * BigInt(b.digits), a.exp + b.exp);
  else {
    // si tronca (non si arrotonda): l'arrotondamento successivo alla metà resta così corretto
    const shift = Math.max(0, DIV_DIGITS + b.digits.length - a.digits.length);
    const num = BigInt(a.digits) * 10n ** BigInt(shift);
    const den = BigInt(b.digits);
    truncated = num % den !== 0n;
    exact = normalize(neg, num / den, a.exp - b.exp - shift);
  }
  if (isZero(exact)) return { ok: true, exact, truncated: false, rounded: exact, rule: 'zero', sig: 1, place: 0 };
  const sig = Math.min(a.digits.length, b.digits.length);
  const rounded = roundSig(exact, sig);
  return { ok: true, exact, truncated, rounded, rule: 'sig', sig, place: rounded.exp };
}

const point = (lang: Lang): string => (lang === 'it' ? ',' : '.');
const sign = (d: Dec): string => (d.neg ? '-' : '');

/** Cifre con la virgola dopo le prime `intLen` (intLen può superare la lunghezza: si completa con zeri). */
function mantissa(digits: string, intLen: number, lang: Lang): string {
  if (digits.length <= intLen) return digits + '0'.repeat(intLen - digits.length);
  return digits.slice(0, intLen) + point(lang) + digits.slice(intLen);
}

/** Scrittura decimale estesa, con le migliaia raggruppate. */
export function toDecimal(d: Dec, lang: Lang): string {
  let int: string;
  let frac = '';
  if (d.exp >= 0) int = isZero(d) ? '0' : d.digits + '0'.repeat(d.exp);
  else {
    const padded = d.digits.padStart(1 - d.exp, '0');
    int = padded.slice(0, d.exp);
    frac = padded.slice(d.exp);
  }
  int = int.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'it' ? '.' : ',');
  return sign(d) + int + (frac ? point(lang) + frac : '');
}

export interface Power {
  mantissa: string;
  exp: number;
}

export function scientific(d: Dec, lang: Lang): Power {
  return { mantissa: sign(d) + mantissa(d.digits, 1, lang), exp: order(d) };
}

/** Notazione ingegneristica: esponente multiplo di 3, mantissa tra 1 e 999. */
export function engineering(d: Dec, lang: Lang): Power {
  const exp = Math.floor(order(d) / 3) * 3;
  const intLen = isZero(d) ? 1 : order(d) - exp + 1;
  return { mantissa: sign(d) + mantissa(d.digits, intLen, lang), exp };
}

export const superscript = (n: number): string => (n < 0 ? '⁻' : '') + [...String(Math.abs(n))].map((c) => SUPER[Number(c)]).join('');

export const powerText = (p: Power): string => `${p.mantissa} × 10${superscript(p.exp)}`;
export const eText = (p: Power): string => `${p.mantissa}e${p.exp}`;

/** Valore con prefisso SI (e unità facoltativa); null fuori dall'intervallo quecto–quetta. */
export function siText(d: Dec, lang: Lang, unit: string): string | null {
  const p = engineering(d, lang);
  const prefix = SI_PREFIXES[p.exp];
  if (prefix === undefined) return null;
  const tail = prefix + unit.trim();
  return tail ? `${p.mantissa} ${tail}` : p.mantissa;
}
