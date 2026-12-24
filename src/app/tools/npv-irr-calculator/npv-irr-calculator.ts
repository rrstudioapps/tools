// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// VAN, TIR e tempo di recupero da flussi di cassa a periodi regolari o con date (come XNPV/XIRR, giorni/365).
// Gli importi sono centesimi interi; solo l'attualizzazione usa la virgola mobile.
import { parseDecimal } from '../../shared/decimal';

export const MAX_FLOWS = 600;
/** Oltre, la ricerca di tutti i TIR costerebbe troppo. */
export const MAX_SIGN_CHANGES = 40;
const MAX_AMOUNT = 1e11;
/** Intervallo di ricerca del TIR: da -99,99% a 100.000.000%. */
const MIN_RATE = -0.9999;
const MAX_RATE = 1e6;
const DAY = 86_400_000;

export type Mode = 'periods' | 'dates';
export type Lang = 'it' | 'en';

export interface Flow {
  /** Tempo dal primo flusso, in periodi (o anni di 365 giorni). */
  t: number;
  /** Data in millisecondi UTC; null nei periodi regolari. */
  date: number | null;
  cents: number;
}

export type ErrorCode = 'empty' | 'line' | 'date' | 'amount' | 'tooMany' | 'rate';
export interface Issue {
  code: ErrorCode;
  /** Riga del testo (da 1); 0 se non riguarda una riga. */
  line: number;
}

/** Data del giorno in UTC; null se non esiste (31 febbraio). */
function utc(y: number, m: number, d: number): number | null {
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  return y >= 1900 && y <= 2200 && back.getUTCMonth() === m - 1 && back.getUTCDate() === d ? ms : null;
}

/** «2026-03-31», oppure «31/03/2026» in italiano e «03/31/2026» in inglese. */
export function parseDate(s: string, lang: Lang): number | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return utc(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(s);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return lang === 'it' ? utc(Number(m[3]), b, a) : utc(Number(m[3]), a, b);
}

function parseCents(s: string, lang: Lang): number | null {
  const n = parseDecimal(s.replace(/[€$£]/g, ''), lang);
  if (n === null || Math.abs(n) > MAX_AMOUNT) return null;
  return Math.sign(n) * Math.round(Math.abs(n) * 100);
}

/** Un flusso per riga; con le date: «data importo» separati da tabulazione, punto e virgola o spazio. */
export function parseFlows(text: string, mode: Mode, lang: Lang): { flows: Flow[] } | { error: Issue } {
  const raw: { date: number | null; cents: number }[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line) continue;
    const fail = (code: ErrorCode) => ({ error: { code, line: i + 1 } });
    let date: number | null = null;
    if (mode === 'dates') {
      const m = /^([^\s;]+)(?:\s*;\s*|\s+)(.+)$/.exec(line);
      if (!m) return fail('line');
      date = parseDate(m[1], lang);
      if (date === null) return fail('date');
      line = m[2];
    }
    const cents = parseCents(line, lang);
    if (cents === null) return fail('amount');
    raw.push({ date, cents });
    if (raw.length > MAX_FLOWS) return { error: { code: 'tooMany', line: 0 } };
  }
  if (raw.length === 0) return { error: { code: 'empty', line: 0 } };
  if (mode === 'periods') return { flows: raw.map((f, i) => ({ ...f, t: i })) };
  raw.sort((a, b) => a.date! - b.date!);
  const start = raw[0].date!;
  return { flows: raw.map((f) => ({ ...f, t: Math.round((f.date! - start) / DAY) / 365 })) };
}

export function npv(rate: number, flows: readonly Flow[]): number {
  return flows.reduce((sum, f) => sum + f.cents / (1 + rate) ** f.t, 0);
}

// ---------- TIR: tutte le radici di Σ c·e^(-t·y), con y = ln(1+r) ----------

interface Term {
  t: number;
  c: number;
}

function signChanges(terms: readonly Term[]): number {
  let n = 0;
  for (let i = 1; i < terms.length; i++) if (Math.sign(terms[i].c) !== Math.sign(terms[i - 1].c)) n++;
  return n;
}

/** Segno della somma (0 se nulla entro l'errore di calcolo), riscalata per non andare in overflow. */
function sign(terms: readonly Term[], y: number): number {
  const top = -y * (y >= 0 ? terms[0].t : terms[terms.length - 1].t);
  let sum = 0;
  let size = 0;
  for (const term of terms) {
    const v = term.c * Math.exp(-term.t * y - top);
    sum += v;
    size += Math.abs(v);
  }
  return Math.abs(sum) <= size * 1e-12 ? 0 : Math.sign(sum);
}

/**
 * Fra due radici della derivata di e^(T·y)·f(y) c'è al massimo una radice di f. Scegliendo T dove i coefficienti
 * cambiano segno, la derivata ha un cambio di segno in meno: la ricorsione finisce e non si perde nessuna radice.
 */
function roots(terms: readonly Term[], lo: number, hi: number): number[] {
  const at = terms.findIndex((x, i) => i > 0 && Math.sign(x.c) !== Math.sign(terms[i - 1].c));
  if (at < 0) return [];
  const pivot = (terms[at - 1].t + terms[at].t) / 2;
  const derived = terms.map((x) => ({ t: x.t, c: x.c * (pivot - x.t) }));
  const scale = derived.reduce((m, x) => Math.max(m, Math.abs(x.c)), 0);
  const points = [lo, ...roots(derived.map((x) => ({ t: x.t, c: x.c / scale })), lo, hi), hi];
  const out: number[] = [];
  const add = (y: number) => {
    if (out.length === 0 || y - out[out.length - 1] > 1e-7) out.push(y);
  };
  for (let i = 0; i + 1 < points.length; i++) {
    let a = points[i];
    let b = points[i + 1];
    const sa = sign(terms, a);
    const sb = sign(terms, b);
    // radice doppia: la curva tocca lo zero in un punto critico senza attraversarlo
    if (sa === 0) add(a);
    if (sa * sb < 0) {
      for (let k = 0; k < 100; k++) {
        const mid = (a + b) / 2;
        const s = sign(terms, mid);
        if (s === 0) a = b = mid;
        else if (s === sa) a = mid;
        else b = mid;
      }
      add((a + b) / 2);
    }
    if (sb === 0) add(points[i + 1]);
  }
  return out;
}

export type IrrResult = { kind: 'ok'; rates: number[] } | { kind: 'none' } | { kind: 'tooComplex' };

export function irr(flows: readonly Flow[]): IrrResult {
  // flussi dello stesso istante sommati, quelli nulli tolti
  const byTime = new Map<number, number>();
  for (const f of flows) byTime.set(f.t, (byTime.get(f.t) ?? 0) + f.cents);
  const terms = [...byTime].filter(([, c]) => c !== 0).map(([t, c]) => ({ t, c })).sort((a, b) => a.t - b.t);
  const changes = signChanges(terms);
  if (changes === 0) return { kind: 'none' };
  if (changes > MAX_SIGN_CHANGES) return { kind: 'tooComplex' };
  const rates = roots(terms, Math.log1p(MIN_RATE), Math.log1p(MAX_RATE)).map((y) => Math.expm1(y));
  return rates.length ? { kind: 'ok', rates } : { kind: 'none' };
}

// ---------- recupero ----------

export interface Payback {
  /** Tempo dal primo flusso (periodi o anni). */
  t: number;
  date: number | null;
  /** Dopo il recupero il cumulato torna negativo. */
  lost: boolean;
}

/**
 * Primo momento in cui il cumulato, dopo essere stato negativo, torna ≥ 0. A periodi regolari il flusso si considera
 * distribuito nel periodo (interpolazione); con le date l'importo arriva tutto in quel giorno.
 */
export function payback(flows: readonly Flow[], values: readonly number[], interpolate: boolean): Payback | 'never' | 'notNeeded' {
  let cum = 0;
  let wasNegative = false;
  let found: Payback | null = null;
  for (let i = 0; i < flows.length; i++) {
    const before = cum;
    cum += values[i];
    // mezzo centesimo di tolleranza per gli errori di attualizzazione
    const negative = cum < -0.5;
    if (negative) {
      wasNegative = true;
      if (found) found.lost = true;
    } else if (wasNegative && !found) {
      const t = interpolate && i > 0 ? flows[i - 1].t + Math.min(1, -before / values[i]) * (flows[i].t - flows[i - 1].t) : flows[i].t;
      found = { t, date: flows[i].date, lost: false };
    }
  }
  return found ?? (wasNegative ? 'never' : 'notNeeded');
}

export interface Row {
  t: number;
  date: number | null;
  cents: number;
  present: number;
  cumulative: number;
  cumulativePresent: number;
}

export interface Analysis {
  rows: Row[];
  /** VAN in centesimi (arrotondato). */
  npv: number;
  /** Somma dei flussi non attualizzati, in centesimi. */
  total: number;
  irr: IrrResult;
  payback: Payback | 'never' | 'notNeeded';
  discountedPayback: Payback | 'never' | 'notNeeded';
}

export type Result = { ok: true; data: Analysis } | { ok: false; error: Issue };

/** `ratePercent`: tasso di sconto in percento, per periodo (o annuo con le date). */
export function analyze(text: string, ratePercent: string, mode: Mode, lang: Lang): Result {
  const parsed = parseFlows(text, mode, lang);
  if ('error' in parsed) return { ok: false, error: parsed.error };
  const pct = parseDecimal(ratePercent, lang);
  if (pct === null || pct <= -100 || pct > 10_000) return { ok: false, error: { code: 'rate', line: 0 } };
  const rate = pct / 100;
  const { flows } = parsed;
  const present = flows.map((f) => f.cents / (1 + rate) ** f.t);
  let cumulative = 0;
  let cumulativePresent = 0;
  const rows = flows.map((f, i): Row => {
    cumulative += f.cents;
    cumulativePresent += present[i];
    return { t: f.t, date: f.date, cents: f.cents, present: present[i], cumulative, cumulativePresent };
  });
  // con tassi negativi vicini a -100% e molti periodi i fattori non sono più rappresentabili
  if (!Number.isFinite(cumulativePresent) || Math.abs(cumulativePresent) > Number.MAX_SAFE_INTEGER) return { ok: false, error: { code: 'rate', line: 0 } };
  const interpolate = mode === 'periods';
  return {
    ok: true,
    data: {
      rows,
      npv: Math.round(cumulativePresent),
      total: cumulative,
      irr: irr(flows),
      payback: payback(flows, flows.map((f) => f.cents), interpolate),
      discountedPayback: payback(flows, present, interpolate),
    },
  };
}

/** CSV della tabella: in italiano «;» e virgola decimale, in inglese «,» e punto. */
export function toCsv(rows: readonly Row[], headers: readonly string[], lang: Lang): string {
  const sep = lang === 'it' ? ';' : ',';
  const num = (cents: number) => {
    const s = (Math.round(cents) / 100).toFixed(2);
    return lang === 'it' ? s.replace('.', ',') : s;
  };
  const head = headers.map((h) => (h.includes(sep) || h.includes('"') ? `"${h.replaceAll('"', '""')}"` : h));
  const body = rows.map((r, i) =>
    [r.date === null ? String(i) : new Date(r.date).toISOString().slice(0, 10), num(r.cents), num(r.present), num(r.cumulative), num(r.cumulativePresent)].join(sep),
  );
  return [head.join(sep), ...body].join('\r\n') + '\r\n';
}
