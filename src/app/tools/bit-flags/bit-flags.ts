// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Maschere di bit con nomi: lettura delle definizioni, valore ↔ flag, operazioni e codice.
 * Tutto in BigInt, sempre limitato alla larghezza scelta (8, 16, 32 o 64 bit).
 */
export const WIDTHS = [8, 16, 32, 64] as const;
export type Width = (typeof WIDTHS)[number];

export const MAX_DEFS = 128;

export interface Flag {
  kind: 'flag';
  name: string;
  mask: bigint;
}
export interface Field {
  kind: 'field';
  name: string;
  mask: bigint;
  shift: number;
  bits: number;
}
export type Def = Flag | Field;

export type DefError = 'syntax' | 'duplicate' | 'range' | 'ref' | 'tooMany';
export type DefsResult = { ok: true; defs: Def[] } | { ok: false; error: DefError; line: number };

export const fullMask = (width: number): bigint => (1n << BigInt(width)) - 1n;

/** Intero in decimale, 0x, 0b o 0o (con «_» come separatore); null se non è un numero. */
export function parseInteger(text: string): bigint | null {
  const m = /^([+-]?)\s*(0x[0-9a-f]+|0b[01]+|0o[0-7]+|\d+)$/i.exec(text.trim().replace(/(?<=[0-9a-f])_(?=[0-9a-f])/gi, ''));
  if (!m || m[2].length > 80) return null;
  const n = BigInt(m[2]);
  return m[1] === '-' ? -n : n;
}

/** Valore nella larghezza scelta: i negativi diventano complemento a due; null se non ci sta. */
export function parseValue(text: string, width: Width): bigint | null {
  const n = parseInteger(text);
  if (n === null || n > fullMask(width) || n < -(1n << BigInt(width - 1))) return null;
  return n & fullMask(width);
}

/** Numero del primo bit libero sopra il più alto già usato. */
const nextBit = (used: bigint): number => (used === 0n ? 0 : used.toString(2).length);

/** Un termine di un'espressione: numero, «1 << n» o il nome di una definizione precedente. */
function term(text: string, width: Width, known: Map<string, Def>): bigint | DefError {
  const t = text.trim().replace(/^\((.*)\)$/, '$1').trim();
  const shifted = /^1[uUlLn]{0,3}\s*<<\s*(\d{1,3})n?$/.exec(t);
  if (shifted) return Number(shifted[1]) < width ? 1n << BigInt(shifted[1]) : 'range';
  const n = parseInteger(t);
  if (n !== null) return n >= 0n && n <= fullMask(width) ? n : 'range';
  if (/^[A-Za-z_]\w*$/.test(t)) return known.get(t)?.mask ?? 'ref';
  return 'syntax';
}

/**
 * Una definizione per riga:
 * `NOME` (bit successivo), `NOME = 0x10`, `NOME = 1 << 4`, `NOME = A | B`,
 * `NOME : 3` (campo di 3 bit), `NOME : 3 @ 8` (campo che parte dal bit 8).
 * Righe vuote e commenti (`#`, `//`) sono ignorati.
 */
export function parseDefs(text: string, width: Width): DefsResult {
  const defs: Def[] = [];
  const known = new Map<string, Def>();
  const symbols = new Set<string>();
  let used = 0n;
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const src = lines[i].replace(/(#|\/\/).*$/, '').trim().replace(/[,;]$/, '');
    if (!src) continue;
    const fail = (error: DefError): DefsResult => ({ ok: false, error, line: i + 1 });
    if (defs.length >= MAX_DEFS) return fail('tooMany');
    const m = /^([A-Za-z_]\w{0,63})\s*(?:=\s*(.+)|:\s*(\d{1,3})(?:\s*@\s*(\d{1,3}))?)?$/.exec(src);
    if (!m) return fail('syntax');
    const [, name, expr, bitsText, atText] = m;
    let def: Def;
    if (bitsText !== undefined) {
      const bits = Number(bitsText);
      const shift = atText === undefined ? nextBit(used) : Number(atText);
      if (bits < 1 || shift + bits > width) return fail('range');
      def = { kind: 'field', name, bits, shift, mask: fullMask(bits) << BigInt(shift) };
    } else if (expr !== undefined) {
      let mask = 0n;
      // parentesi attorno all'intera espressione, come in C: (A | B)
      for (const part of expr.replace(/^\(([^()]*)\)$/, '$1').split('|')) {
        const v = term(part, width, known);
        if (typeof v !== 'bigint') return fail(v);
        mask |= v;
      }
      def = { kind: 'flag', name, mask };
    } else {
      const bit = nextBit(used);
      if (bit >= width) return fail('range');
      def = { kind: 'flag', name, mask: 1n << BigInt(bit) };
    }
    const own = def.kind === 'field' ? [name, name + '_MASK', name + '_SHIFT'] : [name];
    if (own.some((s) => symbols.has(s))) return fail('duplicate');
    own.forEach((s) => symbols.add(s));
    known.set(name, def);
    defs.push(def);
    used |= def.mask;
  }
  return { ok: true, defs };
}

export type FlagState = 'on' | 'partial' | 'off';

/** Un flag è attivo se tutti i suoi bit lo sono; il flag a zero solo quando il valore è zero. */
export function flagState(value: bigint, mask: bigint): FlagState {
  if (mask === 0n) return value === 0n ? 'on' : 'off';
  const hit = value & mask;
  return hit === mask ? 'on' : hit === 0n ? 'off' : 'partial';
}

export function toggleFlag(value: bigint, mask: bigint): bigint {
  return (value & mask) === mask ? value & ~mask : value | mask;
}

export const fieldValue = (value: bigint, field: Field): bigint => (value & field.mask) >> BigInt(field.shift);

/** Scrive un campo; null se il numero non ci sta. */
export function setField(value: bigint, field: Field, n: bigint): bigint | null {
  if (n < 0n || n > fullMask(field.bits)) return null;
  return (value & ~field.mask) | (n << BigInt(field.shift));
}

/** Bit accesi che nessuna definizione copre. */
export function unknownBits(value: bigint, defs: Def[]): bigint {
  return value & ~defs.reduce((m, d) => m | d.mask, 0n);
}

export const toSigned = (value: bigint, width: Width): bigint => (value >> BigInt(width - 1) === 1n ? value - (1n << BigInt(width)) : value);

export const toHex = (value: bigint, width: number): string => '0x' + value.toString(16).toUpperCase().padStart(Math.ceil(width / 4), '0');

/** Binario a gruppi di 4 bit. */
export const toBinary = (value: bigint, width: number): string => value.toString(2).padStart(width, '0').replace(/\B(?=(?:.{4})+$)/g, ' ');

export const OPERATIONS = ['and', 'or', 'xor', 'andnot', 'not', 'shl', 'shr', 'sar', 'rol', 'ror'] as const;
export type Operation = (typeof OPERATIONS)[number];
export const isShift = (op: Operation): boolean => ['shl', 'shr', 'sar', 'rol', 'ror'].includes(op);

/** Operazione fra A e B (per scorrimenti e rotazioni B è il numero di posizioni, da 0 alla larghezza). */
export function operate(op: Operation, a: bigint, b: bigint, width: Width): bigint | null {
  const all = fullMask(width);
  const w = BigInt(width);
  if (isShift(op) && (b < 0n || b > w)) return null;
  switch (op) {
    case 'and':
      return a & b;
    case 'or':
      return a | b;
    case 'xor':
      return a ^ b;
    case 'andnot':
      return a & ~b & all;
    case 'not':
      return ~a & all;
    case 'shl':
      return (a << b) & all;
    case 'shr':
      return a >> b;
    case 'sar':
      return (toSigned(a, width) >> b) & all;
    case 'rol':
      return ((a << (b % w)) | (a >> (w - (b % w)))) & all;
    case 'ror':
      return ((a >> (b % w)) | (a << (w - (b % w)))) & all;
  }
}

export const LANGUAGES = ['c', 'csharp', 'typescript', 'python', 'rust'] as const;
export type CodeLanguage = (typeof LANGUAGES)[number];

/** Costanti da generare: i campi diventano maschera e scorrimento. */
function constants(defs: Def[]): { name: string; value: bigint; shift: boolean }[] {
  return defs.flatMap((d) =>
    d.kind === 'flag'
      ? [{ name: d.name, value: d.mask, shift: false }]
      : [
          { name: d.name + '_MASK', value: d.mask, shift: false },
          { name: d.name + '_SHIFT', value: BigInt(d.shift), shift: true },
        ],
  );
}

const hex = (v: bigint): string => '0x' + v.toString(16).toUpperCase();

export function generateCode(lang: CodeLanguage, defs: Def[], width: Width): string {
  const list = constants(defs);
  const num = (c: { value: bigint; shift: boolean }): string => (c.shift ? String(c.value) : hex(c.value));
  switch (lang) {
    case 'c': {
      const suffix = width === 64 ? 'ULL' : 'U';
      return list.map((c) => `#define ${c.name} ${num(c)}${c.shift ? '' : suffix}`).join('\n');
    }
    case 'csharp': {
      const type = { 8: 'byte', 16: 'ushort', 32: 'uint', 64: 'ulong' }[width];
      const members = list.filter((c) => !c.shift).map((c) => `    ${c.name} = ${num(c)},`);
      const shifts = list.filter((c) => c.shift).map((c) => `    public const int ${c.name} = ${num(c)};`);
      const out = ['[System.Flags]', `public enum Flags : ${type}`, '{', ...members, '}'];
      if (shifts.length) out.push('', 'public static class FlagShifts', '{', ...shifts, '}');
      return out.join('\n');
    }
    case 'typescript': {
      // gli operatori bit a bit di JavaScript sono a 32 bit con segno: dal bit 31 in su serve BigInt
      const big = list.some((c) => c.value > 0x7fffffffn);
      return list.map((c) => `export const ${c.name} = ${num(c)}${big ? 'n' : ''};`).join('\n');
    }
    case 'python': {
      const members = list.filter((c) => !c.shift).map((c) => `    ${c.name} = ${num(c)}`);
      const shifts = list.filter((c) => c.shift).map((c) => `${c.name} = ${num(c)}`);
      return ['from enum import IntFlag', '', '', 'class Flags(IntFlag):', ...members, ...(shifts.length ? ['', '', ...shifts] : [])].join('\n');
    }
    case 'rust':
      return list.map((c) => `pub const ${c.name}: ${c.shift ? 'u32' : 'u' + width} = ${num(c)};`).join('\n');
  }
}
