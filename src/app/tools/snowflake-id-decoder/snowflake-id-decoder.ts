// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Data e parti contenute negli identificatori ordinati nel tempo: ID Snowflake (Discord, X, Instagram, epoca propria),
 * UUID versione 1, 6 e 7 (RFC 9562), ULID e ObjectId di MongoDB.
 */
export const KINDS = ['auto', 'snowflake', 'uuid', 'ulid', 'objectid'] as const;
export type Kind = (typeof KINDS)[number];
export const PLATFORMS = ['discord', 'twitter', 'instagram', 'custom'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const EPOCHS: Record<Exclude<Platform, 'custom'>, number> = {
  discord: 1420070400000,
  twitter: 1288834974657,
  instagram: 1314220021721,
};

export const MAX_IDS = 50;
const MAX_DATE_MS = 8_640_000_000_000_000n;

export interface SnowflakeOptions {
  platform: Platform;
  /** Solo per «custom»: epoca in millisecondi Unix e bit meno significativi dopo il tempo. */
  epoch: number;
  shift: number;
}

export type PartName =
  | 'worker' | 'process' | 'increment' | 'datacenter' | 'machine' | 'sequence' | 'shard' | 'low'
  | 'version' | 'variant' | 'clockSeq' | 'node' | 'nodeType' | 'randA' | 'randB' | 'random' | 'counter';

export interface Part {
  name: PartName;
  value: string;
}

export interface Decoded {
  input: string;
  kind: Exclude<Kind, 'auto'>;
  /** Versione dell'UUID (solo per gli UUID). */
  version?: number;
  /** Millisecondi Unix; null se l'identificatore non contiene una data. */
  ms: number | null;
  /** Data ISO in UTC, con i decimi di microsecondo per UUID v1 e v6. */
  iso: string | null;
  parts: Part[];
}

export type DecodeError = 'unknown' | 'snowflake' | 'uuid' | 'ulid' | 'objectid' | 'date';
export type DecodeResult = { ok: true; data: Decoded } | { ok: false; input: string; error: DecodeError };

const part = (name: PartName, value: bigint | number | string): Part => ({ name, value: String(value) });
const bits = (n: bigint, from: number, count: number): bigint => (n >> BigInt(from)) & ((1n << BigInt(count)) - 1n);

const stripUuid = (s: string): string => s.replace(/^urn:uuid:/i, '').replace(/^\{(.*)\}$/, '$1');
const UUID = /^(?:[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function detect(input: string): Exclude<Kind, 'auto'> | null {
  if (/^\d{1,20}$/.test(input)) return 'snowflake';
  if (UUID.test(stripUuid(input))) return 'uuid';
  if (/^[0-9a-f]{24}$/i.test(input)) return 'objectid';
  if (/^[0-7][0-9A-TV-Z]{25}$/i.test(input)) return 'ulid';
  return null;
}

function done(input: string, kind: Decoded['kind'], ms: bigint | null, parts: Part[], extra = ''): DecodeResult {
  if (ms === null) return { ok: true, data: { input, kind, ms: null, iso: null, parts } };
  if (ms > MAX_DATE_MS || ms < -MAX_DATE_MS) return { ok: false, input, error: 'date' };
  const iso = new Date(Number(ms)).toISOString().replace('Z', extra + 'Z');
  return { ok: true, data: { input, kind, ms: Number(ms), iso, parts } };
}

function snowflake(input: string, options: SnowflakeOptions): DecodeResult {
  if (!/^\d{1,20}$/.test(input) || BigInt(input) >= 1n << 64n) return { ok: false, input, error: 'snowflake' };
  const id = BigInt(input);
  const { platform } = options;
  const shift = platform === 'instagram' ? 23 : platform === 'custom' ? options.shift : 22;
  const epoch = platform === 'custom' ? options.epoch : EPOCHS[platform];
  const parts =
    platform === 'discord'
      ? [part('worker', bits(id, 17, 5)), part('process', bits(id, 12, 5)), part('increment', bits(id, 0, 12))]
      : platform === 'twitter'
        ? [part('datacenter', bits(id, 17, 5)), part('worker', bits(id, 12, 5)), part('sequence', bits(id, 0, 12))]
        : platform === 'instagram'
          ? [part('shard', bits(id, 10, 13)), part('sequence', bits(id, 0, 10))]
          : shift === 22
            ? [part('machine', bits(id, 12, 10)), part('sequence', bits(id, 0, 12))]
            : [part('low', bits(id, 0, shift))];
  return done(input, 'snowflake', (id >> BigInt(shift)) + BigInt(epoch), parts);
}

/** Distanza fra il calendario gregoriano (15 ottobre 1582) e l'epoca Unix, in intervalli di 100 ns. */
const GREGORIAN = 122192928000000000n;

function uuid(input: string): DecodeResult {
  const clean = stripUuid(input);
  if (!UUID.test(clean)) return { ok: false, input, error: 'uuid' };
  const hex = clean.replace(/-/g, '').toLowerCase();
  const n = BigInt('0x' + hex);
  const version = Number(bits(n, 76, 4));
  const top = Number(bits(n, 61, 3));
  const variant = top < 4 ? 'NCS' : top < 6 ? 'RFC 9562' : top < 7 ? 'Microsoft' : 'reserved';
  const rfc = variant === 'RFC 9562';
  const parts: Part[] = rfc ? [part('version', version), part('variant', variant)] : [part('variant', variant)];
  let ms: bigint | null = null;
  let extra = '';
  if (rfc && (version === 1 || version === 6)) {
    const time =
      version === 1
        ? (bits(n, 64, 12) << 48n) | (bits(n, 80, 16) << 32n) | bits(n, 96, 32)
        : (bits(n, 80, 48) << 12n) | bits(n, 64, 12);
    const since = time - GREGORIAN;
    // divisione per difetto anche per le date precedenti al 1970
    const rest = ((since % 10000n) + 10000n) % 10000n;
    ms = (since - rest) / 10000n;
    extra = String(rest).padStart(4, '0');
    const node = hex.slice(20);
    parts.push(part('clockSeq', bits(n, 48, 14)), part('node', node.match(/../g)!.join(':')));
    // bit multicast: il nodo non è l'indirizzo di una scheda di rete
    parts.push(part('nodeType', parseInt(node.slice(0, 2), 16) & 1 ? 'random' : 'mac'));
  } else if (rfc && version === 7) {
    ms = bits(n, 80, 48);
    parts.push(part('randA', '0x' + bits(n, 64, 12).toString(16)), part('randB', '0x' + bits(n, 0, 62).toString(16)));
  }
  const result = done(input, 'uuid', ms, parts, extra);
  if (result.ok && rfc) result.data.version = version;
  return result;
}

function ulid(input: string): DecodeResult {
  // Crockford: maiuscole e minuscole uguali, I e L valgono 1, O vale 0
  const text = input.toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0');
  if (!/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(text)) return { ok: false, input, error: 'ulid' };
  const n = [...text].reduce((acc, c) => (acc << 5n) | BigInt(CROCKFORD.indexOf(c)), 0n);
  return done(input, 'ulid', n >> 80n, [part('random', '0x' + bits(n, 0, 80).toString(16).padStart(20, '0'))]);
}

function objectId(input: string): DecodeResult {
  if (!/^[0-9a-f]{24}$/i.test(input)) return { ok: false, input, error: 'objectid' };
  const hex = input.toLowerCase();
  return done(input, 'objectid', BigInt('0x' + hex.slice(0, 8)) * 1000n, [
    part('random', '0x' + hex.slice(8, 18)),
    part('counter', parseInt(hex.slice(18), 16)),
  ]);
}

export function decode(input: string, kind: Kind, options: SnowflakeOptions): DecodeResult {
  const text = input.trim();
  const actual = kind === 'auto' ? detect(text) : kind;
  switch (actual) {
    case 'snowflake':
      return snowflake(text, options);
    case 'uuid':
      return uuid(text);
    case 'ulid':
      return ulid(text);
    case 'objectid':
      return objectId(text);
    default:
      return { ok: false, input: text, error: 'unknown' };
  }
}

/** Identificatori separati da spazi, virgole, punti e virgola o a capo (le virgolette si ignorano). */
export function splitIds(text: string): string[] {
  return text.split(/[\s,;"'`]+/).filter(Boolean);
}

/**
 * Data scritta come ISO («2024-05-01», «2024-05-01 12:30», con «Z» o fuso facoltativo, senza fuso è UTC)
 * oppure in millisecondi Unix. Null se non valida.
 */
export function parseDate(text: string): number | null {
  const t = text.trim();
  if (/^-?\d{10,15}$/.test(t)) return Number(t);
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,9}))?)?)?\s*(Z|[+-]\d\d:?\d\d)?$/i.exec(t);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map((v) => Number(v ?? 0));
  const ms = Number((m[7] ?? '').padEnd(3, '0').slice(0, 3));
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, d);
  date.setUTCHours(h, mi, s, ms);
  if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return null;
  const zone = /^([+-])(\d\d):?(\d\d)$/.exec(m[8] ?? '');
  const offset = zone ? (zone[1] === '-' ? -1 : 1) * (Number(zone[2]) * 60 + Number(zone[3])) : 0;
  return date.getTime() - offset * 60000;
}

/** Il più piccolo Snowflake creabile in un istante (utile per filtrare per data); null se fuori intervallo. */
export function firstId(ms: number, options: SnowflakeOptions): string | null {
  const shift = options.platform === 'instagram' ? 23 : options.platform === 'custom' ? options.shift : 22;
  const epoch = options.platform === 'custom' ? options.epoch : EPOCHS[options.platform];
  const since = BigInt(ms) - BigInt(epoch);
  if (since < 0n) return null;
  const id = since << BigInt(shift);
  return id < 1n << 64n ? id.toString() : null;
}
