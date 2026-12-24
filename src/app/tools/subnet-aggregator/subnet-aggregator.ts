// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Aggregazione di elenchi CIDR IPv4 e IPv6. Logica pura: ogni voce diventa un intervallo di interi (BigInt),
 * gli intervalli si uniscono e si sottraggono, poi si ricompongono nel minor numero possibile di prefissi.
 */

import { compressIpv6, formatIpv4, parseIpv4Cidr, parseIpv6Cidr } from '../subnet-calculator/subnet';

export type Version = 4 | 6;

/** Intervallo chiuso di indirizzi. */
export interface Range {
  start: bigint;
  end: bigint;
}

export interface Entry extends Range {
  version: Version;
  /** Testo come scritto dall'utente. */
  text: string;
  /** Numero di riga, da 1. */
  line: number;
  /** Il CIDR aveva bit di host impostati (es. 10.0.0.5/24): si usa la rete intera. */
  hostBits: boolean;
}

export interface BadEntry {
  text: string;
  line: number;
}

export interface ParsedList {
  entries: Entry[];
  bad: BadEntry[];
  /** L'elenco supera i limiti: non viene elaborato. */
  tooBig: boolean;
}

export const MAX_TEXT = 500_000;
export const MAX_ENTRIES = 10_000;
/** Oltre questo numero di prefissi in uscita ci si ferma. */
export const MAX_PREFIXES = 50_000;

const bitsOf = (v: Version): number => (v === 4 ? 32 : 128);

export function formatAddress(version: Version, n: bigint): string {
  return version === 4 ? formatIpv4(Number(n)) : compressIpv6(n);
}

/** Un solo indirizzo o un CIDR (anche IPv4 con maschera puntata). */
function parseBlock(s: string): (Range & { version: Version; hostBits: boolean }) | null {
  const version: Version = s.includes(':') ? 6 : 4;
  const r = version === 4 ? parseIpv4Cidr(s) : parseIpv6Cidr(s);
  if ('error' in r) return null;
  const ip = BigInt(r.ip);
  const size = 1n << BigInt(bitsOf(version) - r.prefix);
  const start = ip - (ip % size);
  return { version, start, end: start + size - 1n, hostBits: start !== ip };
}

/** Una voce: indirizzo, CIDR o intervallo «primo - ultimo» (stessa versione, in ordine). */
export function parseEntry(s: string): (Range & { version: Version; hostBits: boolean }) | null {
  const text = s.trim();
  const dash = text.indexOf('-');
  if (dash < 0) return parseBlock(text);
  const a = text.slice(0, dash).trim();
  const b = text.slice(dash + 1).trim();
  if (a.includes('/') || b.includes('/') || /\s/.test(a) || /\s/.test(b)) return null;
  const from = parseBlock(a);
  const to = parseBlock(b);
  if (!from || !to || from.version !== to.version || from.start > to.start) return null;
  return { version: from.version, start: from.start, end: to.start, hostBits: false };
}

/** Le voci di una riga senza commento: separate da virgole, punti e virgola o spazi. */
function splitLine(line: string): string[] {
  return line
    .split(/[,;]/)
    .map((c) => c.trim())
    .filter((c) => c !== '')
    .flatMap((chunk) => {
      // intervallo con spazi attorno al trattino, oppure «indirizzo maschera»: una voce sola
      const joined = chunk.replace(/\s*-\s*/g, '-').replace(/\s*\/\s*/g, '/');
      return /^\d+\.\d+\.\d+\.\d+\s+255\.\d+\.\d+\.\d+$/.test(joined) ? [joined] : joined.split(/\s+/);
    });
}

/** Legge l'elenco: una o più voci per riga, `#` inizia un commento. */
export function parseList(text: string): ParsedList {
  const out: ParsedList = { entries: [], bad: [], tooBig: false };
  if (text.length > MAX_TEXT) return { ...out, tooBig: true };
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    for (const item of splitLine(lines[i].replace(/#.*$/, ''))) {
      if (out.entries.length + out.bad.length >= MAX_ENTRIES) return { entries: [], bad: [], tooBig: true };
      const r = parseEntry(item);
      if (r) out.entries.push({ ...r, text: item, line: i + 1 });
      else out.bad.push({ text: item.slice(0, 80), line: i + 1 });
    }
  }
  return out;
}

const cmp = (a: bigint, b: bigint): number => (a < b ? -1 : a > b ? 1 : 0);

/** Unione: intervalli ordinati, disgiunti e non adiacenti. */
export function mergeRanges(ranges: readonly Range[]): Range[] {
  const sorted = [...ranges].sort((a, b) => cmp(a.start, b.start));
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.start <= last.end + 1n) {
      if (r.end > last.end) last.end = r.end;
    } else out.push({ start: r.start, end: r.end });
  }
  return out;
}

/** `base` meno `remove`; entrambi già uniti con `mergeRanges`. */
export function subtractRanges(base: readonly Range[], remove: readonly Range[]): Range[] {
  const out: Range[] = [];
  let j = 0;
  for (const b of base) {
    let start = b.start;
    while (j < remove.length && remove[j].end < start) j++;
    for (let k = j; k < remove.length && remove[k].start <= b.end; k++) {
      if (remove[k].start > start) out.push({ start, end: remove[k].start - 1n });
      start = remove[k].end + 1n;
    }
    if (start <= b.end) out.push({ start, end: b.end });
  }
  return out;
}

/** Numero minimo di prefissi che coprono esattamente l'intervallo, in ordine. Si ferma dopo `limit` prefissi. */
export function rangeToCidrs(version: Version, range: Range, limit = MAX_PREFIXES): { address: bigint; prefix: number }[] {
  const bits = bitsOf(version);
  const out: { address: bigint; prefix: number }[] = [];
  let start = range.start;
  while (start <= range.end && out.length < limit) {
    let host = 0;
    // il blocco cresce finché resta allineato e non esce dall'intervallo
    while (host < bits) {
      const size = 1n << BigInt(host + 1);
      if (start % size !== 0n || start + size - 1n > range.end) break;
      host++;
    }
    out.push({ address: start, prefix: bits - host });
    start += 1n << BigInt(host);
  }
  return out;
}

export function countAddresses(ranges: readonly Range[]): bigint {
  return ranges.reduce((n, r) => n + r.end - r.start + 1n, 0n);
}

export interface FamilyResult {
  version: Version;
  ranges: Range[];
  cidrs: string[];
  addresses: bigint;
  /** Indirizzi tolti dalle esclusioni. */
  removed: bigint;
}

export interface Aggregation {
  families: FamilyResult[];
  /** I prefissi sono più di MAX_PREFIXES: l'elenco sarebbe incompleto, quindi non lo si dà. */
  tooMany: boolean;
}

export function aggregate(include: readonly Entry[], exclude: readonly Entry[]): Aggregation {
  const families: FamilyResult[] = [];
  let total = 0;
  for (const version of [4, 6] as const) {
    const inc = mergeRanges(include.filter((e) => e.version === version));
    if (inc.length === 0) continue;
    const ranges = subtractRanges(inc, mergeRanges(exclude.filter((e) => e.version === version)));
    const cidrs: string[] = [];
    for (const r of ranges) {
      for (const c of rangeToCidrs(version, r, MAX_PREFIXES + 1 - total - cidrs.length)) cidrs.push(`${formatAddress(version, c.address)}/${c.prefix}`);
      if (total + cidrs.length > MAX_PREFIXES) return { families: [], tooMany: true };
    }
    total += cidrs.length;
    const addresses = countAddresses(ranges);
    families.push({ version, ranges, cidrs, addresses, removed: countAddresses(inc) - addresses });
  }
  return { families, tooMany: false };
}

export function rangeText(version: Version, r: Range): string {
  return r.start === r.end ? formatAddress(version, r.start) : `${formatAddress(version, r.start)} - ${formatAddress(version, r.end)}`;
}

export type OverlapKind = 'duplicate' | 'contained' | 'partial';

export interface Overlap {
  kind: OverlapKind;
  /** Voce che si sovrappone a una precedente. */
  entry: Entry;
  other: Entry;
}

/**
 * Voci che condividono indirizzi con un'altra: per ciascuna si indica quella che, fra le precedenti in ordine
 * di inizio (a parità la più ampia), arriva più lontano. Al massimo `limit` esempi, il conteggio è esatto.
 */
export function findOverlaps(entries: readonly Entry[], limit = 100): { count: number; list: Overlap[] } {
  const sorted = [...entries].sort((a, b) => a.version - b.version || cmp(a.start, b.start) || cmp(b.end, a.end) || a.line - b.line);
  const list: Overlap[] = [];
  let count = 0;
  let far: Entry | null = null;
  for (const e of sorted) {
    if (far && far.version === e.version && e.start <= far.end) {
      count++;
      if (list.length < limit) {
        const kind: OverlapKind = e.start === far.start && e.end === far.end ? 'duplicate' : e.end <= far.end ? 'contained' : 'partial';
        list.push({ kind, entry: e, other: far });
      }
    }
    if (!far || far.version !== e.version || e.end > far.end) far = e;
  }
  return { count, list };
}

export type Membership = 'inside' | 'partly' | 'outside';

/** Quanto di `query` sta nel risultato. */
export function membership(families: readonly FamilyResult[], query: Range & { version: Version }): Membership {
  const ranges = families.find((f) => f.version === query.version)?.ranges ?? [];
  const hits = ranges.filter((r) => r.start <= query.end && r.end >= query.start);
  if (hits.length === 0) return 'outside';
  return hits.length === 1 && hits[0].start <= query.start && hits[0].end >= query.end ? 'inside' : 'partly';
}

/** Le voci che toccano `query`. */
export function touching(entries: readonly Entry[], query: Range & { version: Version }): Entry[] {
  return entries.filter((e) => e.version === query.version && e.start <= query.end && e.end >= query.start);
}
