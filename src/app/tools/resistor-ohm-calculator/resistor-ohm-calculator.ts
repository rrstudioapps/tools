// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { formatNumber, parseDecimal } from '../../shared/decimal';

export type Lang = 'it' | 'en';

// ---------- numeri con prefissi SI ----------

const MULT: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, 'μ': 1e-6, m: 1e-3, R: 1, k: 1e3, K: 1e3, M: 1e6, G: 1e9 };

/**
 * Valore con prefisso SI ("4,7k", "10 mA", "2M") o in notazione RKM con il prefisso al posto della virgola ("4k7", "4R7").
 * m = milli, M = mega. L'unità finale (Ω, ohm, V, A, W) è facoltativa. null se non valido o negativo.
 */
export function parseSI(input: string, lang: Lang): number | null {
  const s = input.replace(/\s/g, '').replace(/(ohms?|[ΩΩVAW])$/i, '');
  if (s === '' || s.startsWith('-')) return null;
  const rkm = s.match(/^(\d+)([RnuµμmkKMG])(\d+)$/);
  if (rkm) return clean(Number(`${rkm[1]}.${rkm[3]}`) * MULT[rkm[2]]);
  const m = s.match(/^(.*?)([pnuµμmRkKMG])?$/);
  if (!m) return null;
  const n = parseDecimal(m[1], lang);
  if (n === null || n < 0) return null;
  const v = clean(n * (m[2] ? MULT[m[2]] : 1));
  return Number.isFinite(v) ? v : null;
}

/** Toglie il rumore della virgola mobile (4,7 × 1000 → 4700 esatto). */
function clean(n: number): number {
  return Number(n.toPrecision(12));
}

const PREFIXES: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];

/** "4,7 kΩ": sceglie il prefisso e mostra al massimo 5 cifre significative. */
export function formatSI(value: number, unit: string, lang: Lang): string {
  const v = Number(value.toPrecision(5));
  if (v === 0) return `0 ${unit}`;
  const [f, p] = PREFIXES.find(([factor]) => Math.abs(v) >= factor) ?? PREFIXES[PREFIXES.length - 1];
  return `${formatNumber(v / f, lang)} ${p}${unit}`;
}

// ---------- codice colori (IEC 60062) ----------

export const COLORS = ['black', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'violet', 'grey', 'white', 'gold', 'silver', 'none'] as const;
export type Color = (typeof COLORS)[number];

export const DIGIT_COLORS: readonly Color[] = COLORS.slice(0, 10);
const MULTIPLIER_EXP: Partial<Record<Color, number>> = {
  silver: -2, gold: -1, black: 0, brown: 1, red: 2, orange: 3, yellow: 4, green: 5, blue: 6, violet: 7, grey: 8, white: 9,
};
export const MULTIPLIER_COLORS: readonly Color[] = ['silver', 'gold', ...DIGIT_COLORS];
export const TOLERANCE: Partial<Record<Color, number>> = {
  brown: 1, red: 2, orange: 0.05, yellow: 0.02, green: 0.5, blue: 0.25, violet: 0.1, grey: 0.01, gold: 5, silver: 10, none: 20,
};
export const TEMPCO: Partial<Record<Color, number>> = {
  black: 250, brown: 100, red: 50, orange: 15, yellow: 25, green: 20, blue: 10, violet: 5, grey: 1,
};
export const TOLERANCE_COLORS = Object.keys(TOLERANCE) as Color[];
export const TEMPCO_COLORS = Object.keys(TEMPCO) as Color[];

export type BandCount = 4 | 5 | 6;
export type BandRole = 'digit' | 'multiplier' | 'tolerance' | 'tempco';

export function bandRoles(count: BandCount): BandRole[] {
  const digits: BandRole[] = count === 4 ? ['digit', 'digit'] : ['digit', 'digit', 'digit'];
  return [...digits, 'multiplier', 'tolerance', ...(count === 6 ? (['tempco'] as BandRole[]) : [])];
}

export function colorsFor(role: BandRole): readonly Color[] {
  if (role === 'digit') return DIGIT_COLORS;
  if (role === 'multiplier') return MULTIPLIER_COLORS;
  return role === 'tolerance' ? TOLERANCE_COLORS : TEMPCO_COLORS;
}

export interface Decoded {
  ohms: number;
  tolerance: number;
  min: number;
  max: number;
  tempco: number | null;
}

/** Valore dai colori delle bande (nell'ordine di bandRoles). null se un colore non è ammesso in quella posizione. */
export function decodeBands(colors: readonly Color[]): Decoded | null {
  const count = colors.length as BandCount;
  if (count !== 4 && count !== 5 && count !== 6) return null;
  const roles = bandRoles(count);
  if (colors.some((c, i) => !colorsFor(roles[i]).includes(c))) return null;
  const digits = count === 4 ? 2 : 3;
  const significand = colors.slice(0, digits).reduce((n, c) => n * 10 + DIGIT_COLORS.indexOf(c), 0);
  const ohms = clean(significand * 10 ** MULTIPLIER_EXP[colors[digits]]!);
  const tolerance = TOLERANCE[colors[digits + 1]]!;
  return {
    ohms,
    tolerance,
    min: clean(ohms * (1 - tolerance / 100)),
    max: clean(ohms * (1 + tolerance / 100)),
    tempco: count === 6 ? TEMPCO[colors[5]]! : null,
  };
}

/**
 * Colori per un valore. 'digits': il valore ha troppe cifre significative per il numero di bande;
 * 'range': fuori dai moltiplicatori disponibili.
 */
export function encodeBands(
  ohms: number, count: BandCount, tolerance: Color, tempco: Color,
): { ok: true; colors: Color[] } | { ok: false; error: 'digits' | 'range' } {
  const digits = count === 4 ? 2 : 3;
  if (!(ohms > 0) || !Number.isFinite(ohms)) return { ok: false, error: 'range' };
  let exp = Math.floor(Math.log10(ohms)) - (digits - 1);
  // sotto il moltiplicatore minimo il valore si scrive con zeri iniziali (0,05 Ω = 0-5 × 0,01)
  if (exp < -2) exp = -2;
  const significand = clean(ohms / 10 ** exp);
  if (exp > 9) return { ok: false, error: 'range' };
  if (!Number.isInteger(significand)) return { ok: false, error: exp === -2 && significand < 10 ** (digits - 1) ? 'range' : 'digits' };
  const colors: Color[] = [...String(significand).padStart(digits, '0')].map((d) => DIGIT_COLORS[Number(d)]);
  colors.push(MULTIPLIER_COLORS[exp + 2], tolerance);
  if (count === 6) colors.push(tempco);
  return { ok: true, colors };
}

// ---------- serie E (IEC 60063) ----------

export type Series = 'E12' | 'E24' | 'E96';

const E24 = [100, 110, 120, 130, 150, 160, 180, 200, 220, 240, 270, 300, 330, 360, 390, 430, 470, 510, 560, 620, 680, 750, 820, 910];

/** Valori di una decade, come interi da 100 a 999. La E96 coincide con 10^(i/96) arrotondato a tre cifre. */
export const SERIES: Record<Series, readonly number[]> = {
  E12: E24.filter((_, i) => i % 2 === 0),
  E24,
  E96: Array.from({ length: 96 }, (_, i) => Math.round(100 * 10 ** (i / 96))),
};

export interface Nearest {
  below: number;
  above: number;
  nearest: number;
  /** Scarto in percentuale del valore scelto rispetto a quello richiesto. */
  error: number;
}

/** Valori normalizzati più vicini (sotto, sopra, migliore). below = above se il valore è già nella serie. */
export function nearestStandard(value: number, series: Series): Nearest | null {
  if (!(value >= 1e-3 && value <= 1e11)) return null;
  const decade = Math.floor(Math.log10(value)) - 2;
  const all = [decade - 1, decade, decade + 1].flatMap((d) => SERIES[series].map((v) => clean(v * 10 ** d)));
  const x = clean(value);
  const below = all.filter((v) => v <= x).pop()!;
  const above = all.find((v) => v >= x)!;
  const nearest = x - below <= above - x ? below : above;
  return { below, above, nearest, error: ((nearest - x) / x) * 100 };
}

// ---------- sigle SMD ----------

const EIA96_MULT: Record<string, number> = {
  Z: 0.001, Y: 0.01, R: 0.01, X: 0.1, S: 0.1, A: 1, B: 10, H: 10, C: 100, D: 1000, E: 10000, F: 100000,
};

export type SmdKind = 'jumper' | 'three' | 'four' | 'decimal' | 'eia96';
export interface Smd {
  kind: SmdKind;
  ohms: number;
  /** Altra lettura possibile (es. "47R": EIA-96 oppure 47 Ω). */
  alt?: number;
}

/** Sigla stampata su un resistore SMD: 3 o 4 cifre, con la R come virgola, o codice EIA-96. */
export function decodeSmd(input: string): Smd | null {
  const s = input.trim().toUpperCase();
  if (/^0{1,4}$/.test(s)) return { kind: 'jumper', ohms: 0 };
  if (/^\d{3,4}$/.test(s)) {
    const ohms = clean(Number(s.slice(0, -1)) * 10 ** Number(s.slice(-1)));
    return { kind: s.length === 3 ? 'three' : 'four', ohms };
  }
  const eia = s.match(/^(\d{2})([ZYRXSABHCDEF])$/);
  const code = eia ? Number(eia[1]) : 0;
  if (eia && code >= 1 && code <= 96) {
    const ohms = clean(SERIES.E96[code - 1] * EIA96_MULT[eia[2]]);
    return eia[2] === 'R' ? { kind: 'eia96', ohms, alt: code } : { kind: 'eia96', ohms };
  }
  if (/^(?=.{2,5}$)\d*R\d*$/.test(s) && /\d/.test(s)) return { kind: 'decimal', ohms: Number(s.replace('R', '.')) };
  return null;
}

// ---------- legge di Ohm ----------

export interface Ohm {
  v: number;
  i: number;
  r: number;
  p: number;
}

/** Da esattamente due grandezze (le altre null) ricava tutte e quattro. null se non sono due o non sono positive. */
export function solveOhm(known: { [K in keyof Ohm]: number | null }): Ohm | null {
  const { v, i, r, p } = known;
  const given = [v, i, r, p].filter((x) => x !== null);
  if (given.length !== 2 || given.some((x) => !(x > 0))) return null;
  let out: Ohm;
  if (v !== null && i !== null) out = { v, i, r: v / i, p: v * i };
  else if (v !== null && r !== null) out = { v, i: v / r, r, p: (v * v) / r };
  else if (v !== null && p !== null) out = { v, i: p / v, r: (v * v) / p, p };
  else if (i !== null && r !== null) out = { v: i * r, i, r, p: i * i * r };
  else if (i !== null && p !== null) out = { v: p / i, i, r: p / (i * i), p };
  else out = { v: Math.sqrt(p! * r!), i: Math.sqrt(p! / r!), r: r!, p: p! };
  return Object.values(out).every((x) => Number.isFinite(x)) ? out : null;
}

// ---------- serie, parallelo, partitore, LED ----------

export const MAX_RESISTORS = 100;

/** Elenco di valori separati da spazi, a capo, punto e virgola o "+" (non la virgola: è il decimale italiano). */
export function parseList(input: string, lang: Lang): number[] | null {
  const parts = input.split(/[\s;+]+/).filter((p) => p !== '');
  if (parts.length === 0 || parts.length > MAX_RESISTORS) return null;
  const values = parts.map((p) => parseSI(p, lang));
  return values.every((v) => v !== null) ? (values as number[]) : null;
}

export function inSeries(values: readonly number[]): number {
  return clean(values.reduce((a, b) => a + b, 0));
}

/** Un ramo a 0 Ω cortocircuita tutto. */
export function inParallel(values: readonly number[]): number {
  if (values.some((v) => v === 0)) return 0;
  return clean(1 / values.reduce((a, b) => a + 1 / b, 0));
}

export interface Divider {
  vout: number;
  i: number;
  p1: number;
  p2: number;
}

/** Partitore senza carico: R1 verso l'ingresso, R2 verso massa. */
export function divider(vin: number, r1: number, r2: number): Divider | null {
  if (!(vin >= 0) || !(r1 >= 0) || !(r2 >= 0) || !(r1 + r2 > 0)) return null;
  const i = vin / (r1 + r2);
  return { vout: clean(i * r2), i: clean(i), p1: clean(i * i * r1), p2: clean(i * i * r2) };
}

export interface Led {
  exact: number;
  /** Primo valore E24 non inferiore a quello esatto: la corrente non supera quella richiesta. */
  standard: number;
  current: number;
  power: number;
  /** Potenza nominale consigliata (almeno il doppio di quella dissipata), null oltre 10 W. */
  rating: number | null;
}

export const RATINGS = [0.125, 0.25, 0.5, 1, 2, 3, 5, 10];

/** Resistenza in serie a uno o più LED in serie; corrente in ampere. 'voltage' se l'alimentazione non basta. */
export function ledResistor(
  supply: number, forward: number, current: number, count: number,
): { ok: true; led: Led } | { ok: false; error: 'input' | 'voltage' } {
  if (!(supply > 0) || !(forward > 0) || !(current > 0) || !Number.isInteger(count) || count < 1 || count > 100) {
    return { ok: false, error: 'input' };
  }
  const drop = clean(supply - forward * count);
  if (drop <= 0) return { ok: false, error: 'voltage' };
  const exact = clean(drop / current);
  const near = nearestStandard(exact, 'E24');
  if (!near) return { ok: false, error: 'input' };
  const real = drop / near.above;
  const power = drop * real;
  return {
    ok: true,
    led: { exact, standard: near.above, current: real, power, rating: RATINGS.find((w) => w >= 2 * power) ?? null },
  };
}
