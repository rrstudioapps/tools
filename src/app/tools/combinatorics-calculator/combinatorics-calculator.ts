// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Calcolo combinatorio esatto (BigInt) e probabilità discrete: logica pura.

/** Limite di n e k per i conteggi esatti (10000! ha circa 35700 cifre). */
export const MAX_COUNT = 10_000;
export const MAX_BINOMIAL_N = 100_000;
export const MAX_TRIALS = 1_000_000_000;
export const MAX_DAYS = 1_000_000_000;
export const MAX_PEOPLE = 100_000;

/** Intero non negativo scritto in cifre (spazi ammessi); null se non valido o oltre `max`. */
export function parseCount(text: string, max: number): number | null {
  const t = text.replace(/\s/g, '');
  if (!/^\d{1,15}$/.test(t)) return null;
  const n = Number(t);
  return n <= max ? n : null;
}

export function factorial(n: number): bigint {
  let r = 1n;
  for (let i = 2n; i <= BigInt(n); i++) r *= i;
  return r;
}

/** Disposizioni semplici n·(n−1)·…·(n−k+1); 0 se k > n. */
export function arrangements(n: number, k: number): bigint {
  if (k > n) return 0n;
  let r = 1n;
  for (let i = 0; i < k; i++) r *= BigInt(n - i);
  return r;
}

/** Coefficiente binomiale C(n, k); 0 se k > n. */
export function choose(n: number, k: number): bigint {
  if (k > n) return 0n;
  const m = Math.min(k, n - k);
  let r = 1n;
  // dopo il passo i, r = C(n − m + i, i): la divisione è sempre esatta
  for (let i = 1; i <= m; i++) r = (r * BigInt(n - m + i)) / BigInt(i);
  return r;
}

/** Combinazioni con ripetizione C(n+k−1, k). */
export function chooseRepeated(n: number, k: number): bigint {
  if (n === 0) return k === 0 ? 1n : 0n;
  return choose(n + k - 1, k);
}

export interface Counts {
  permutations: bigint;
  arrangements: bigint;
  arrangementsRep: bigint;
  combinations: bigint;
  combinationsRep: bigint;
}

export function counts(n: number, k: number): Counts {
  return {
    permutations: factorial(n),
    arrangements: arrangements(n, k),
    arrangementsRep: BigInt(n) ** BigInt(k),
    combinations: choose(n, k),
    combinationsRep: chooseRepeated(n, k),
  };
}

export interface Groups {
  sizes: number[];
  total: number;
}

/**
 * Permutazioni con ripetizione: un elenco di numeri («4, 4, 2, 1») dà le dimensioni dei gruppi di oggetti uguali;
 * qualunque altro testo è una parola di cui contare le lettere (spazi ignorati, maiuscole e minuscole uguali).
 * null se vuoto o con più di MAX_COUNT oggetti.
 */
export function parseGroups(text: string): Groups | null {
  const t = text.trim();
  if (t === '' || t.length > 20_000) return null;
  let sizes: number[];
  if (/^[\d\s,;+]+$/.test(t)) {
    sizes = t.split(/[\s,;+]+/).filter(Boolean).map(Number).filter((s) => s > 0);
  } else {
    const found = new Map<string, number>();
    for (const c of t.normalize('NFC').toLocaleUpperCase('it').replace(/\s/g, '')) found.set(c, (found.get(c) ?? 0) + 1);
    sizes = [...found.values()];
  }
  const total = sizes.reduce((a, b) => a + b, 0);
  return total >= 1 && total <= MAX_COUNT ? { sizes, total } : null;
}

/** total! / (s1!·s2!·…), calcolato come prodotto di binomiali. */
export function multinomial(sizes: readonly number[]): bigint {
  let r = 1n;
  let used = 0;
  for (const s of sizes) {
    used += s;
    r *= choose(used, s);
  }
  return r;
}

export interface BigShown {
  /** Numero di cifre decimali. */
  digits: number;
  /** Cifre intere raggruppate, solo se il numero è corto. */
  exact: string | null;
  /** Approssimazione «m × 10^e» per i numeri lunghi. */
  mantissa: string;
  exponent: number;
}

/** Come mostrare un intero grande: per intero fino a 30 cifre, altrimenti in notazione scientifica. */
export function describeBig(value: bigint, lang: 'it' | 'en'): BigShown {
  const s = value.toString();
  const digits = s.length;
  if (digits <= 30) {
    return { digits, exact: s.replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'it' ? '.' : ','), mantissa: '', exponent: 0 };
  }
  // 7 cifre significative con arrotondamento sulla ottava
  let head = String(Math.round(Number(s.slice(0, 8)) / 10));
  let exponent = digits - 1;
  if (head.length > 7) {
    head = head.slice(0, 7);
    exponent++;
  }
  return { digits, exact: null, mantissa: head[0] + (lang === 'it' ? ',' : '.') + head.slice(1), exponent };
}

/** Una probabilità che non è né certa né impossibile non deve diventare 0 o 1 per i limiti della virgola mobile. */
const uncertain = (p: number): number => Math.min(1 - Number.EPSILON, Math.max(Number.MIN_VALUE, p));

export interface Binomial {
  exactly: number;
  atMost: number;
  atLeast: number;
  mean: number;
  deviation: number;
}

/** Distribuzione binomiale: n prove indipendenti di probabilità p, k successi (0 ≤ k ≤ n). */
export function binomial(n: number, p: number, k: number): Binomial {
  let exactly = 0;
  let atMost = 0;
  let atLeast = 0;
  let logC = 0;
  for (let i = 0; i <= n; i++) {
    let term: number;
    if (p === 0) term = i === 0 ? 1 : 0;
    else if (p === 1) term = i === n ? 1 : 0;
    else term = Math.exp(logC + i * Math.log(p) + (n - i) * Math.log1p(-p));
    if (i <= k) atMost += term;
    if (i >= k) atLeast += term;
    if (i === k) exactly = term;
    logC += Math.log((n - i) / (i + 1));
  }
  if (p > 0 && p < 1 && n > 0) {
    exactly = uncertain(exactly);
    atMost = k < n ? uncertain(atMost) : 1;
    atLeast = k > 0 ? uncertain(atLeast) : 1;
  }
  return { exactly, atMost: Math.min(1, atMost), atLeast: Math.min(1, atLeast), mean: n * p, deviation: Math.sqrt(n * p * (1 - p)) };
}

/** Probabilità di almeno un successo in n prove: 1 − (1 − p)^n, stabile anche per p piccolissime. */
export function atLeastOne(p: number, n: number): number {
  if (n === 0 || p === 0) return 0;
  return p === 1 ? 1 : uncertain(-Math.expm1(n * Math.log1p(-p)));
}

/** Probabilità di nessun successo: (1 − p)^n, senza passare da 1 − «almeno uno». */
export function noneOf(p: number, n: number): number {
  if (n === 0 || p === 0) return 1;
  return p === 1 ? 0 : uncertain(Math.exp(n * Math.log1p(-p)));
}

/** Prove necessarie perché «almeno un successo» raggiunga `target` (0 < target < 1); null se impossibile (p = 0). */
export function trialsFor(p: number, target: number): number | null {
  if (p <= 0) return null;
  if (p >= 1) return 1;
  // la tolleranza evita di contare una prova in più quando il rapporto è un intero con rumore di virgola mobile
  const n = Math.ceil(Math.log1p(-target) / Math.log1p(-p) - 1e-9);
  return Math.max(1, n);
}

/** Probabilità che fra `people` persone almeno due abbiano lo stesso «giorno» fra `days` equiprobabili. */
export function birthdayShared(people: number, days: number): number {
  if (people > days) return 1;
  if (people < 2) return 0;
  let log = 0;
  for (let i = 1; i < people; i++) log += Math.log1p(-i / days);
  return uncertain(-Math.expm1(log));
}

/** Il minimo di persone per cui la probabilità di una coincidenza raggiunge `target` (0 < target < 1). */
export function birthdayPeople(days: number, target: number): number {
  let log = 0;
  let people = 1;
  while (people <= days && -Math.expm1(log) < target) {
    log += Math.log1p(-people / days);
    people++;
  }
  return people;
}

/** Probabilità scritta come «1/6», «25%» o «0,25»; null se non è fra 0 e 1. */
export function parseProbability(text: string, parse: (s: string) => number | null): number | null {
  const t = text.trim();
  const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(t);
  let v: number | null;
  if (fraction) v = Number(fraction[1]) / Number(fraction[2]);
  else if (t.endsWith('%')) {
    const n = parse(t.slice(0, -1));
    v = n === null ? null : n / 100;
  } else v = parse(t);
  return v !== null && v >= 0 && v <= 1 ? v : null;
}

/** Probabilità in percentuale, senza far sembrare certo o impossibile ciò che non lo è. */
export function formatPercent(p: number, lang: 'it' | 'en'): string {
  const x = p * 100;
  const dec = (s: string) => (lang === 'it' ? s.replace('.', ',') : s);
  if (p <= 0) return '0%';
  if (p >= 1) return '100%';
  if (p < 1e-300) return '< 10^-300%';
  if (x < 0.001) return dec(x.toExponential(3).replace('e', ' × 10^')) + '%';
  if (x > 99.9999) return '> ' + dec('99.9999') + '%';
  return dec(String(Number(x.toFixed(4)))) + '%';
}
