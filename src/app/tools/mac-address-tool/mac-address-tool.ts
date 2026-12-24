// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura sugli indirizzi MAC (IEEE 802): formati, bit del primo ottetto, EUI-64 modificato (RFC 4291),
// link-local IPv6 (RFC 4291 + RFC 5952) e generazione di indirizzi amministrati localmente. Nessun elenco di produttori.

export type MacFormat = 'colon' | 'hyphen' | 'dot' | 'bare';
export const MAC_FORMATS: readonly MacFormat[] = ['colon', 'hyphen', 'dot', 'bare'];
export const MAX_GENERATED = 100;

/**
 * Accetta aa:bb:cc:dd:ee:ff, AA-BB-CC-DD-EE-FF, aabb.ccdd.eeff e aabbccddeeff.
 * Con «:» o «-» sono ammessi gli ottetti di una sola cifra (es. 0:1b:63:…). I separatori non si mescolano.
 */
export function parseMac(text: string): number[] | null {
  const s = text.trim();
  let hex: string;
  if (/^[0-9a-f]{12}$/i.test(s)) hex = s;
  else if (/^[0-9a-f]{4}(\.[0-9a-f]{4}){2}$/i.test(s)) hex = s.replace(/\./g, '');
  else if (/^[0-9a-f]{1,2}([:-])[0-9a-f]{1,2}(\1[0-9a-f]{1,2}){4}$/i.test(s)) {
    hex = s.split(/[:-]/).map((p) => p.padStart(2, '0')).join('');
  } else return null;
  return Array.from({ length: 6 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

const hex2 = (n: number): string => n.toString(16).padStart(2, '0');

export function formatMac(bytes: readonly number[], format: MacFormat, upper: boolean): string {
  const h = bytes.map(hex2);
  let out: string;
  if (format === 'colon') out = h.join(':');
  else if (format === 'hyphen') out = h.join('-');
  else if (format === 'dot') out = [0, 2, 4].map((i) => h.slice(i, i + 2).join('')).join('.');
  else out = h.join('');
  return upper ? out.toUpperCase() : out;
}

export type SpecialKind = 'broadcast' | 'zero' | 'ipv4multicast' | 'ipv6multicast' | 'bridge' | 'vrrp' | 'documentation';
/** Quadrante SLAP (IEEE 802c, vedi RFC 8948): vale solo per gli indirizzi locali unicast. */
export type Slap = 'aai' | 'eli' | 'sai' | 'reserved';

export interface MacInfo {
  multicast: boolean;
  local: boolean;
  slap: Slap | null;
  special: SpecialKind | null;
  /** Il primo ottetto in binario, con i due bit meno significativi U/L e I/G. */
  firstBits: string;
}

function specialKind(b: readonly number[]): SpecialKind | null {
  const h = b.map(hex2).join('');
  if (h === 'ffffffffffff') return 'broadcast';
  if (h === '000000000000') return 'zero';
  if (h.startsWith('01005e') && b[3] < 0x80) return 'ipv4multicast';
  if (h.startsWith('3333')) return 'ipv6multicast';
  if (h.startsWith('0180c200000') || h.startsWith('0180c200001') || h.startsWith('0180c200002')) return 'bridge';
  if (h.startsWith('00005e0001') || h.startsWith('00005e0002')) return 'vrrp';
  if (h.startsWith('00005e0053') || h.startsWith('01005e9010')) return 'documentation';
  return null;
}

export function analyzeMac(b: readonly number[]): MacInfo {
  const multicast = (b[0] & 1) === 1;
  const local = (b[0] & 2) === 2;
  const quadrant: Record<number, Slap> = { 0x0: 'aai', 0x8: 'eli', 0xc: 'sai', 0x4: 'reserved' };
  return {
    multicast,
    local,
    slap: local && !multicast ? quadrant[b[0] & 0x0c] : null,
    special: specialKind(b),
    firstBits: b[0].toString(2).padStart(8, '0'),
  };
}

/** Identificatore di interfaccia EUI-64 modificato: FF:FE nel mezzo e bit U/L invertito (RFC 4291, appendice A). */
export function modifiedEui64(b: readonly number[]): number[] {
  return [b[0] ^ 0x02, b[1], b[2], 0xff, 0xfe, b[3], b[4], b[5]];
}

export function formatEui64(bytes: readonly number[], upper: boolean): string {
  const out = bytes.map(hex2).join(':');
  return upper ? out.toUpperCase() : out;
}

/** Scrittura canonica RFC 5952 di otto gruppi da 16 bit. */
export function compressIpv6(groups: readonly number[]): string {
  let best = -1;
  let bestLen = 1; // un solo gruppo a zero non si abbrevia
  for (let i = 0; i < groups.length; ) {
    let j = i;
    while (j < groups.length && groups[j] === 0) j++;
    if (j - i > bestLen) {
      best = i;
      bestLen = j - i;
    }
    i = j + 1;
  }
  const h = groups.map((g) => g.toString(16));
  return best < 0 ? h.join(':') : `${h.slice(0, best).join(':')}::${h.slice(best + bestLen).join(':')}`;
}

export function linkLocal(b: readonly number[]): string {
  const e = modifiedEui64(b);
  return compressIpv6([0xfe80, 0, 0, 0, ...[0, 2, 4, 6].map((i) => (e[i] << 8) | e[i + 1])]);
}

export type PrefixError = 'format' | 'multicast' | 'universal';
/** «aai»: quadrante amministrato (x2); «any»: qualunque indirizzo locale unicast (x2, x6, xA, xE). */
export type GenKind = 'aai' | 'any';

/** Prefisso facoltativo da 1 a 5 ottetti; deve essere di un indirizzo locale unicast. */
export function parsePrefix(text: string, kind: GenKind): { ok: true; bytes: number[] } | { ok: false; error: PrefixError | 'quadrant' } {
  const s = text.trim().replace(/[:.-]$/, '');
  if (s === '') return { ok: true, bytes: [] };
  if (!/^[0-9a-f]{2}([:.-]?[0-9a-f]{2}){0,4}$/i.test(s)) return { ok: false, error: 'format' };
  const hex = s.replace(/[:.-]/g, '');
  const bytes = Array.from({ length: hex.length / 2 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
  if (bytes[0] & 1) return { ok: false, error: 'multicast' };
  if (!(bytes[0] & 2)) return { ok: false, error: 'universal' };
  if (kind === 'aai' && (bytes[0] & 0x0c) !== 0) return { ok: false, error: 'quadrant' };
  return { ok: true, bytes };
}

export type RandomBytes = (length: number) => Uint8Array;
const secureBytes: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));

/** Genera indirizzi locali unicast distinti (con 5 ottetti fissi ne esistono 256, più del massimo richiesto). */
export function generateMacs(count: number, prefix: readonly number[], kind: GenKind, random: RandomBytes = secureBytes): number[][] {
  const total = Math.min(Math.max(Math.trunc(count) || 0, 0), MAX_GENERATED);
  const out = new Map<string, number[]>();
  while (out.size < total) {
    const rest = random(6 - prefix.length);
    const b = [...prefix, ...rest];
    if (prefix.length === 0) b[0] = kind === 'aai' ? (b[0] & 0xf0) | 0x02 : (b[0] & 0xfc) | 0x02;
    out.set(b.join(','), b);
  }
  return [...out.values()];
}
