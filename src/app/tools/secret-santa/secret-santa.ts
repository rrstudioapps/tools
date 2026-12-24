// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Sorteggio per lo scambio dei regali. Un abbinamento perfetto (cammini aumentanti) dice se il sorteggio è possibile;
 * poi ogni persona, in ordine casuale, riceve un destinatario casuale fra quelli che lasciano il resto risolvibile:
 * nessun tentativo a vuoto. La casualità viene solo da `crypto.getRandomValues`.
 */
import { tryBase64ToBytes, bytesToBase64 } from '../../shared/base64';
import { type U32, cryptoU32, shuffle } from '../random-number-generator/random-number-generator';

export const LIMITS = { people: [3, 100], name: 40, note: 200, exclusions: 300, names: 5000, rules: 8000 } as const;
export const HASH_PREFIX = '#d=';

export type SantaError =
  | { code: 'few' | 'many' }
  | { code: 'long' | 'chars' | 'duplicate'; name: string }
  | { code: 'rule' | 'self'; line: number }
  | { code: 'unknown'; line: number; name: string }
  | { code: 'rules' }
  | { code: 'nobody' | 'noone'; name: string }
  | { code: 'impossible' };

const fold = (s: string): string => s.normalize('NFC').toLocaleLowerCase('it');
const clean = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ').trim();

export function parseNames(text: string): { names: string[]; error: SantaError | null } {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const line of text.split(/\r?\n/)) {
    const name = clean(line);
    if (!name) continue;
    const short = name.slice(0, LIMITS.name);
    if (name.length > LIMITS.name) return { names, error: { code: 'long', name: short } };
    if (/[,>]/.test(name)) return { names, error: { code: 'chars', name } };
    if (seen.has(fold(name))) return { names, error: { code: 'duplicate', name } };
    seen.add(fold(name));
    names.push(name);
    if (names.length > LIMITS.people[1]) return { names, error: { code: 'many' } };
  }
  return { names, error: names.length < LIMITS.people[0] ? { code: 'few' } : null };
}

/**
 * Esclusioni, una per riga: «Anna, Bruno» (nessuno dei due regala all'altro; anche più di due nomi) oppure
 * «Anna > Bruno» (solo Anna non regala a Bruno). Il risultato è `allowed[chi][aChi]`.
 */
export function parseRules(text: string, names: readonly string[]): { allowed: boolean[][]; error: SantaError | null } {
  const index = new Map(names.map((n, i) => [fold(n), i]));
  const allowed = names.map((_, i) => names.map((__, j) => i !== j));
  const lines = text.split(/\r?\n/);
  let count = 0;
  for (let l = 0; l < lines.length; l++) {
    const row = clean(lines[l]);
    if (!row) continue;
    const line = l + 1;
    const fail = (error: SantaError) => ({ allowed, error });
    if (++count > LIMITS.exclusions) return fail({ code: 'rules' });
    const oneWay = row.includes('>');
    const parts = row.split(oneWay ? '>' : ',').map(clean);
    if (parts.length < 2 || parts.some((p) => !p || /[,>]/.test(p)) || (oneWay && parts.length !== 2)) return fail({ code: 'rule', line });
    const ids: number[] = [];
    for (const p of parts) {
      const i = index.get(fold(p));
      if (i === undefined) return fail({ code: 'unknown', line, name: p.slice(0, LIMITS.name) });
      if (ids.includes(i)) return fail({ code: 'self', line });
      ids.push(i);
    }
    if (oneWay) allowed[ids[0]][ids[1]] = false;
    else for (const a of ids) for (const b of ids) if (a !== b) allowed[a][b] = false;
  }
  return { allowed, error: null };
}

/** Cammino aumentante da `giver` (Kuhn): aggiorna `owner` (destinatario → chi gli regala). */
function augment(giver: number, allowed: readonly boolean[][], owner: number[], seen: boolean[]): boolean {
  for (let r = 0; r < owner.length; r++) {
    if (!allowed[giver][r] || seen[r]) continue;
    seen[r] = true;
    if (owner[r] < 0 || augment(owner[r], allowed, owner, seen)) {
      owner[r] = giver;
      return true;
    }
  }
  return false;
}

/** Destinatario di ciascuno, oppure null se con queste esclusioni nessun sorteggio è possibile. */
export function draw(allowed: readonly boolean[][], u32: U32 = cryptoU32): number[] | null {
  const n = allowed.length;
  let owner = new Array<number>(n).fill(-1);
  for (let g = 0; g < n; g++) if (!augment(g, allowed, owner, new Array<boolean>(n).fill(false))) return null;
  const result = new Array<number>(n).fill(-1);
  const fixed = new Array<boolean>(n).fill(false);
  const ids = allowed.map((_, i) => i);
  for (const g of shuffle(ids, u32)) {
    const current = owner.indexOf(g);
    for (const r of shuffle(ids.filter((r) => allowed[g][r] && !fixed[r]), u32)) {
      if (r !== current) {
        // prova ad assegnare r a g: chi aveva r deve trovare un altro posto, fra quelli ancora liberi
        const trial = [...owner];
        const other = trial[r];
        trial[current] = -1;
        trial[r] = g;
        const seen = fixed.slice();
        seen[r] = true;
        if (!augment(other, allowed, trial, seen)) continue;
        owner = trial;
      }
      result[g] = r;
      fixed[r] = true;
      break;
    }
  }
  return result;
}

export function santa(namesText: string, rulesText: string, u32: U32 = cryptoU32): { ok: true; names: string[]; to: number[] } | { ok: false; error: SantaError } {
  const { names, error } = parseNames(namesText);
  if (error) return { ok: false, error };
  const rules = parseRules(rulesText, names);
  if (rules.error) return { ok: false, error: rules.error };
  for (let i = 0; i < names.length; i++) {
    if (!rules.allowed[i].some(Boolean)) return { ok: false, error: { code: 'nobody', name: names[i] } };
    if (!rules.allowed.some((row) => row[i])) return { ok: false, error: { code: 'noone', name: names[i] } };
  }
  const to = draw(rules.allowed, u32);
  return to ? { ok: true, names, to } : { ok: false, error: { code: 'impossible' } };
}

/** Un biglietto: chi regala, a chi e l'eventuale messaggio. */
export interface Ticket {
  from: string;
  to: string;
  note: string;
}

/** Dati di un solo biglietto, codificati (non cifrati) per l'hash del link. */
export function encodeTicket(t: Ticket): string {
  return HASH_PREFIX + bytesToBase64(new TextEncoder().encode(JSON.stringify([t.from, t.to, t.note])), true);
}

/** null se l'hash non è un biglietto; 'invalid' se lo è ma è rovinato. */
export function decodeTicket(hash: string): Ticket | 'invalid' | null {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  const payload = hash.slice(HASH_PREFIX.length);
  const bytes = payload.length <= 2000 ? tryBase64ToBytes(payload) : null;
  if (!bytes) return 'invalid';
  try {
    const raw: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!Array.isArray(raw) || raw.length !== 3 || !raw.every((v) => typeof v === 'string')) return 'invalid';
    const [from, to, note] = raw as string[];
    if (!from || !to || from.length > LIMITS.name || to.length > LIMITS.name || note.length > LIMITS.note) return 'invalid';
    return { from, to, note };
  } catch {
    return 'invalid';
  }
}
