// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Somme di controllo (CRC del catalogo «CRC RevEng», Adler-32, Fletcher) calcolate a pezzi,
 * e cifre di controllo (Luhn, Verhoeff, Damm, ISO 7064 MOD 97-10, EAN/GTIN).
 */

export const MAX_TEXT = 200_000;
export const MAX_FILE_BYTES = 256 * 1024 * 1024;
export const MAX_NUMBER = 1000;

export const SUM_IDS = [
  'crc8-smbus', 'crc8-maxim', 'crc16-arc', 'crc16-modbus', 'crc16-ibm3740', 'crc16-xmodem', 'crc16-kermit', 'crc16-x25',
  'crc32', 'crc32-bzip2', 'crc32-mpeg2', 'crc32c', 'crc64-xz', 'crc64-ecma', 'adler32', 'fletcher16', 'fletcher32', 'fletcher64',
] as const;
export type SumId = (typeof SUM_IDS)[number];

export const SUM_LABEL: Record<SumId, string> = {
  'crc8-smbus': 'CRC-8/SMBUS',
  'crc8-maxim': 'CRC-8/MAXIM-DOW',
  'crc16-arc': 'CRC-16/ARC',
  'crc16-modbus': 'CRC-16/MODBUS',
  'crc16-ibm3740': 'CRC-16/IBM-3740 (CCITT-FALSE)',
  'crc16-xmodem': 'CRC-16/XMODEM',
  'crc16-kermit': 'CRC-16/KERMIT',
  'crc16-x25': 'CRC-16/IBM-SDLC (X-25)',
  crc32: 'CRC-32/ISO-HDLC (zip, PNG)',
  'crc32-bzip2': 'CRC-32/BZIP2',
  'crc32-mpeg2': 'CRC-32/MPEG-2',
  crc32c: 'CRC-32C (iSCSI)',
  'crc64-xz': 'CRC-64/XZ',
  'crc64-ecma': 'CRC-64/ECMA-182',
  adler32: 'Adler-32',
  fletcher16: 'Fletcher-16',
  fletcher32: 'Fletcher-32',
  fletcher64: 'Fletcher-64',
};

interface Sum {
  update(data: Uint8Array): void;
  /** Valore in esadecimale maiuscolo, con gli zeri iniziali. Non altera lo stato. */
  hex(): string;
}

const hexOf = (v: number, bits: number): string => (v >>> 0).toString(16).toUpperCase().padStart(bits / 4, '0');

function reflectBits(value: bigint, width: number): bigint {
  let out = 0n;
  for (let i = 0; i < width; i++) out |= ((value >> BigInt(i)) & 1n) << BigInt(width - 1 - i);
  return out;
}

/** Tabella a 256 voci per registri fino a 64 bit, divisa in parte alta e bassa. */
function table(width: number, poly: bigint, reflected: boolean): { hi: Uint32Array; lo: Uint32Array } {
  const hi = new Uint32Array(256);
  const lo = new Uint32Array(256);
  // senza riflessione il registro è allineato in cima (a 32 bit, o a 64 per i CRC-64)
  const size = width > 32 ? 64 : 32;
  const mask = (1n << BigInt(size)) - 1n;
  const p = reflected ? reflectBits(poly, width) : poly << BigInt(size - width);
  const top = 1n << BigInt(size - 1);
  for (let n = 0; n < 256; n++) {
    let c = reflected ? BigInt(n) : BigInt(n) << BigInt(size - 8);
    for (let k = 0; k < 8; k++) {
      if (reflected) c = c & 1n ? (c >> 1n) ^ p : c >> 1n;
      else c = c & top ? ((c << 1n) ^ p) & mask : (c << 1n) & mask;
    }
    hi[n] = Number(c >> 32n);
    lo[n] = Number(c & 0xffffffffn);
  }
  return { hi, lo };
}

const tables = new Map<string, { hi: Uint32Array; lo: Uint32Array }>();
function cachedTable(width: number, poly: bigint, reflected: boolean) {
  const key = `${width}:${poly}:${reflected}`;
  let t = tables.get(key);
  if (!t) tables.set(key, (t = table(width, poly, reflected)));
  return t;
}

/** CRC fino a 32 bit; `reflected` vale sia per l'ingresso sia per l'uscita (come in tutto l'elenco). */
function crc(width: 8 | 16 | 32, poly: number, init: number, reflected: boolean, xorout: number): Sum {
  const t = cachedTable(width, BigInt(poly), reflected).lo;
  const start = reflected ? Number(reflectBits(BigInt(init), width)) : (init << (32 - width)) >>> 0;
  let reg = start;
  return {
    update(data) {
      let r = reg;
      if (reflected) for (let i = 0; i < data.length; i++) r = (r >>> 8) ^ t[(r ^ data[i]) & 0xff];
      else for (let i = 0; i < data.length; i++) r = (r << 8) ^ t[((r >>> 24) ^ data[i]) & 0xff];
      reg = r >>> 0;
    },
    hex: () => hexOf((reflected ? reg : reg >>> (32 - width)) ^ xorout, width),
  };
}

/** CRC-64 su due metà da 32 bit (molto più veloce dei BigInt). Init e xorout: tutti zeri o tutti uno. */
function crc64(poly: bigint, reflected: boolean, ones: boolean): Sum {
  const t = cachedTable(64, poly, reflected);
  const fill = ones ? 0xffffffff : 0;
  let hi = fill;
  let lo = fill;
  return {
    update(data) {
      let h = hi;
      let l = lo;
      for (let i = 0; i < data.length; i++) {
        if (reflected) {
          const n = (l ^ data[i]) & 0xff;
          l = ((l >>> 8) | (h << 24)) ^ t.lo[n];
          h = (h >>> 8) ^ t.hi[n];
        } else {
          const n = ((h >>> 24) ^ data[i]) & 0xff;
          h = ((h << 8) | (l >>> 24)) ^ t.hi[n];
          l = (l << 8) ^ t.lo[n];
        }
      }
      hi = h >>> 0;
      lo = l >>> 0;
    },
    hex: () => hexOf(hi ^ fill, 32) + hexOf(lo ^ fill, 32),
  };
}

function adler32(): Sum {
  let a = 1;
  let b = 0;
  return {
    update(data) {
      // 5552 byte è il massimo prima che le somme superino 32 bit
      for (let start = 0; start < data.length; start += 5552) {
        const end = Math.min(start + 5552, data.length);
        for (let i = start; i < end; i++) {
          a += data[i];
          b += a;
        }
        a %= 65521;
        b %= 65521;
      }
    },
    hex: () => hexOf(b, 16) + hexOf(a, 16),
  };
}

/** Fletcher su parole little-endian di `size` byte; l'ultima parola incompleta si completa con zeri. */
function fletcher(size: 1 | 2 | 4): Sum {
  const mod = 2 ** (size * 8) - 1;
  let a = 0;
  let b = 0;
  let word = 0;
  let filled = 0;
  return {
    update(data) {
      for (let i = 0; i < data.length; i++) {
        word += data[i] * 2 ** (8 * filled);
        if (++filled === size) {
          a = (a + word) % mod;
          b = (b + a) % mod;
          word = 0;
          filled = 0;
        }
      }
    },
    hex() {
      const lastA = filled ? (a + word) % mod : a;
      const lastB = filled ? (b + lastA) % mod : b;
      return hexOf(lastB, size * 8) + hexOf(lastA, size * 8);
    },
  };
}

const FACTORY: Record<SumId, () => Sum> = {
  'crc8-smbus': () => crc(8, 0x07, 0, false, 0),
  'crc8-maxim': () => crc(8, 0x31, 0, true, 0),
  'crc16-arc': () => crc(16, 0x8005, 0, true, 0),
  'crc16-modbus': () => crc(16, 0x8005, 0xffff, true, 0),
  'crc16-ibm3740': () => crc(16, 0x1021, 0xffff, false, 0),
  'crc16-xmodem': () => crc(16, 0x1021, 0, false, 0),
  'crc16-kermit': () => crc(16, 0x1021, 0, true, 0),
  'crc16-x25': () => crc(16, 0x1021, 0xffff, true, 0xffff),
  crc32: () => crc(32, 0x04c11db7, 0xffffffff, true, 0xffffffff),
  'crc32-bzip2': () => crc(32, 0x04c11db7, 0xffffffff, false, 0xffffffff),
  'crc32-mpeg2': () => crc(32, 0x04c11db7, 0xffffffff, false, 0),
  crc32c: () => crc(32, 0x1edc6f41, 0xffffffff, true, 0xffffffff),
  'crc64-xz': () => crc64(0x42f0e1eba9ea3693n, true, true),
  'crc64-ecma': () => crc64(0x42f0e1eba9ea3693n, false, false),
  adler32,
  fletcher16: () => fletcher(1),
  fletcher32: () => fletcher(2),
  fletcher64: () => fletcher(4),
};

export type SumResult = Record<SumId, string>;

/** Calcolo incrementale di tutte le somme insieme. */
export function createSums(): { update(data: Uint8Array): void; result(): SumResult } {
  const all = SUM_IDS.map((id) => [id, FACTORY[id]()] as const);
  return {
    update: (data) => all.forEach(([, s]) => s.update(data)),
    result: () => Object.fromEntries(all.map(([id, s]) => [id, s.hex()])) as SumResult,
  };
}

export function sumBytes(data: Uint8Array): SumResult {
  const s = createSums();
  s.update(data);
  return s.result();
}

/** Byte da testo esadecimale («0A 1b», «0x0a,0x1b», «0a:1b»); null se non è esadecimale o ha cifre dispari. */
export function parseHex(text: string): Uint8Array | null {
  const parts = text.split(/[\s,:;-]+/).map((p) => p.replace(/^0x/i, '')).filter((p) => p !== '');
  if (parts.some((p) => !/^[0-9a-f]+$/i.test(p) || p.length % 2 !== 0)) return null;
  const joined = parts.join('');
  const out = new Uint8Array(joined.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(joined.slice(i * 2, i * 2 + 2), 16);
  return out;
}

/** Somme che corrispondono al valore atteso (esadecimale, con o senza 0x e spazi). */
export function matching(expected: string, result: SumResult): SumId[] {
  const e = expected.replace(/\s+/g, '').replace(/^0x/i, '').toUpperCase();
  return e ? SUM_IDS.filter((id) => result[id] === e) : [];
}

// ---------------------------------------------------------------- cifre di controllo

export const CHECK_IDS = ['luhn', 'verhoeff', 'damm', 'mod97', 'ean'] as const;
export type CheckId = (typeof CHECK_IDS)[number];

export type CheckError = 'empty' | 'chars' | 'tooLong';
export interface CheckReport {
  /** Il numero, ripulito da spazi e trattini. */
  clean: string;
  /** Esito della verifica dell'intero numero; null se la lunghezza non lo permette. */
  valid: boolean | null;
  /** Cifra (o due cifre) da aggiungere al numero; null se la lunghezza non lo permette. */
  digit: string | null;
}

const D = [
  '0123456789', '1234067895', '2340178956', '3401289567', '4012395678',
  '5987604321', '6598710432', '7659821043', '8765932104', '9876543210',
];
const P = [
  '0123456789', '1576283094', '5803796142', '8916043527',
  '9453126870', '4286573901', '2793806415', '7046913258',
];
const INV = '0432156789';
const DAMM = [
  '0317598642', '7092154863', '4206871359', '1750983426', '6123045978',
  '3674209581', '5869720134', '8945362017', '9438617205', '2581436790',
];

function luhnSum(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) d = d * 2 > 9 ? d * 2 - 9 : d * 2;
    sum += d;
  }
  return sum;
}

function verhoeffState(digits: string, offset: number): number {
  let c = 0;
  for (let i = 0; i < digits.length; i++) c = Number(D[c][Number(P[(i + offset) % 8][Number(digits[digits.length - 1 - i])])]);
  return c;
}

const dammState = (digits: string): number => [...digits].reduce((s, d) => Number(DAMM[s][Number(d)]), 0);

/** Resto modulo 97 con le lettere lette come 10-35. */
function mod97(text: string): number {
  let r = 0;
  for (const ch of text) {
    const v = parseInt(ch, 36);
    r = (r * (v > 9 ? 100 : 10) + v) % 97;
  }
  return r;
}

/** Cifra GTIN: pesi 3 e 1 alternati a partire dall'ultima cifra dei dati. */
function eanDigit(data: string): string {
  let sum = 0;
  for (let i = 0; i < data.length; i++) sum += Number(data[data.length - 1 - i]) * (i % 2 === 0 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

export function checkNumber(id: CheckId, input: string): { ok: true; report: CheckReport } | { ok: false; error: CheckError } {
  const clean = input.replace(/[\s-]+/g, '').toUpperCase();
  if (!clean) return { ok: false, error: 'empty' };
  if (clean.length > MAX_NUMBER) return { ok: false, error: 'tooLong' };
  if (!(id === 'mod97' ? /^[0-9A-Z]+$/ : /^\d+$/).test(clean)) return { ok: false, error: 'chars' };

  const long = clean.length > 1;
  let valid: boolean | null;
  let digit: string | null;
  switch (id) {
    case 'luhn':
      valid = long ? luhnSum(clean) % 10 === 0 : null;
      digit = String((10 - (luhnSum(clean + '0') % 10)) % 10);
      break;
    case 'verhoeff':
      valid = long ? verhoeffState(clean, 0) === 0 : null;
      digit = INV[verhoeffState(clean, 1)];
      break;
    case 'damm':
      valid = long ? dammState(clean) === 0 : null;
      digit = String(dammState(clean));
      break;
    case 'mod97':
      valid = clean.length > 2 && /\d\d$/.test(clean) ? mod97(clean) === 1 : null;
      digit = String(98 - mod97(clean + '00')).padStart(2, '0');
      break;
    case 'ean':
      valid = [8, 12, 13, 14].includes(clean.length) ? eanDigit(clean.slice(0, -1)) === clean.slice(-1) : null;
      digit = [7, 11, 12, 13].includes(clean.length) ? eanDigit(clean) : null;
      break;
  }
  return { ok: true, report: { clean, valid, digit } };
}
