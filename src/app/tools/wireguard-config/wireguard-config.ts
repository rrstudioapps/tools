// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Configurazioni WireGuard: chiavi X25519, indirizzi assegnati da una rete, file di server e client.
import { bytesToBase64, base64ToBytes } from '../../shared/base64';
import { compressIpv6, formatIpv4, maskOf, maskOf6, parseIpv4, parseIpv4Cidr, parseIpv6, parseIpv6Cidr } from '../subnet-calculator/subnet';

export const MAX_CLIENTS = 50;
export const MAX_NAME = 40;
export const DEFAULT_PORT = 51820;

export interface KeyPair {
  priv: string;
  pub: string;
}

export interface Client extends KeyPair {
  name: string;
  psk: string;
}

export type AllowedMode = 'full' | 'vpn' | 'custom';

export interface WgSettings {
  network4: string;
  network6: string;
  endpoint: string;
  port: string;
  dns: string;
  allowedMode: AllowedMode;
  allowedCustom: string;
  keepalive: string;
  usePsk: boolean;
  nat: boolean;
  iface: string;
}

export const DEFAULT_SETTINGS: WgSettings = {
  network4: '10.8.0.0/24',
  network6: '',
  endpoint: '',
  port: String(DEFAULT_PORT),
  dns: '',
  allowedMode: 'full',
  allowedCustom: '',
  keepalive: '25',
  usePsk: true,
  nat: false,
  iface: 'eth0',
};

export type WgError =
  | 'network4' | 'network6' | 'tooMany' | 'noClients' | 'endpoint' | 'port' | 'dns' | 'allowed' | 'keepalive' | 'iface'
  | 'serverKey' | 'clientKey' | 'psk' | 'duplicateKey';

export interface WgFile {
  /** Nome del file (e, per wg-quick, dell'interfaccia). */
  name: string;
  /** Nome del client; vuoto per il server. */
  client: string;
  text: string;
}

export type BuildResult = { ok: true; server: WgFile; clients: WgFile[] } | { ok: false; errors: WgError[] };

// ---------- chiavi ----------

/** Chiave WireGuard: 32 byte in base64 canonico (44 caratteri con il «=» finale). */
const KEY_RE = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;

export function isKey(s: string): boolean {
  return KEY_RE.test(s);
}

/** Come `wg genkey`: azzera e fissa i bit che X25519 ignora (RFC 7748 §5). */
export function clamp(key: Uint8Array): Uint8Array {
  const k = Uint8Array.from(key);
  k[0] &= 248;
  k[31] = (k[31] & 127) | 64;
  return k;
}

// intestazione PKCS#8 di una chiave privata X25519 (RFC 8410)
const PKCS8_PREFIX = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];

/** Chiave pubblica = X25519(privata, punto base 9). Lancia se WebCrypto non ha X25519. */
export async function publicKeyBytes(priv: Uint8Array): Promise<Uint8Array> {
  const alg = { name: 'X25519' };
  const basePoint = new Uint8Array(32);
  basePoint[0] = 9;
  const secret = await crypto.subtle.importKey('pkcs8', new Uint8Array([...PKCS8_PREFIX, ...priv]), alg, false, ['deriveBits']);
  const base = await crypto.subtle.importKey('raw', basePoint, alg, false, []);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'X25519', public: base }, secret, 256));
}

export async function derivePublicKey(priv: string): Promise<string> {
  return bytesToBase64(await publicKeyBytes(base64ToBytes(priv)));
}

export async function supportsX25519(): Promise<boolean> {
  try {
    await publicKeyBytes(new Uint8Array(32).fill(1));
    return true;
  } catch {
    return false;
  }
}

export async function generateKeyPair(): Promise<KeyPair> {
  const raw = clamp(crypto.getRandomValues(new Uint8Array(32)));
  const priv = bytesToBase64(raw);
  return { priv, pub: await derivePublicKey(priv) };
}

/** Chiave precondivisa: 32 byte casuali (come `wg genpsk`). */
export function generatePsk(): string {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(32)));
}

// ---------- indirizzi ----------

interface Net4 {
  base: number;
  prefix: number;
}
interface Net6 {
  base: bigint;
  prefix: number;
}

export function parseNetwork4(s: string): Net4 | null {
  if (!s.includes('/')) return null;
  const r = parseIpv4Cidr(s);
  if ('error' in r || r.prefix < 8 || r.prefix > 30) return null;
  return { base: (r.ip & maskOf(r.prefix)) >>> 0, prefix: r.prefix };
}

export function parseNetwork6(s: string): Net6 | null {
  if (!s.includes('/')) return null;
  const r = parseIpv6Cidr(s);
  if ('error' in r || r.prefix < 48 || r.prefix > 120) return null;
  return { base: r.ip & maskOf6(r.prefix), prefix: r.prefix };
}

/** Indirizzo numero `n` della rete (1 = server, 2 = primo client…). */
function host4(net: Net4, n: number): string {
  return formatIpv4((net.base + n) >>> 0);
}
function host6(net: Net6, n: number): string {
  return compressIpv6(net.base + BigInt(n));
}

/** Elenco di reti separate da virgole o spazi, riportate all'indirizzo di rete; null se una non è valida. */
export function parseAllowed(s: string): string[] | null {
  const parts = s.split(/[\s,]+/).filter(Boolean);
  if (parts.length === 0 || parts.length > 64) return null;
  const out: string[] = [];
  for (const p of parts) {
    if (p.includes(':')) {
      const r = parseIpv6Cidr(p);
      if ('error' in r) return null;
      out.push(`${compressIpv6(r.ip & maskOf6(r.prefix))}/${r.prefix}`);
    } else {
      const r = parseIpv4Cidr(p);
      if ('error' in r) return null;
      out.push(`${formatIpv4((r.ip & maskOf(r.prefix)) >>> 0)}/${r.prefix}`);
    }
  }
  return out;
}

const HOSTNAME_RE = /^(?=.{1,253}$)([A-Za-z0-9_]([A-Za-z0-9_-]{0,61}[A-Za-z0-9_])?\.)*[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.?$/;

/** Nome host con almeno un carattere non numerico nell'ultima etichetta («1.2.3» non è un nome). */
function isHostname(s: string): boolean {
  if (!HOSTNAME_RE.test(s)) return false;
  return !/^\d+$/.test(s.replace(/\.$/, '').split('.').at(-1)!);
}

/** Indirizzo pubblico del server come va scritto in «Endpoint» (IPv6 fra parentesi quadre), senza porta. */
export function endpointHost(s: string): string | null {
  const t = s.trim();
  const v6 = /^\[(.*)\]$/.exec(t)?.[1] ?? t;
  if (v6.includes(':')) return parseIpv6(v6) === null ? null : `[${v6}]`;
  if (v6 !== t) return null;
  return parseIpv4(t) !== null || isHostname(t) ? t : null;
}

/** DNS: indirizzi IP o domini di ricerca (come li accetta wg-quick). null se una voce non è valida. */
export function parseDns(s: string): string[] | null {
  const parts = s.split(/[\s,]+/).filter(Boolean);
  if (parts.length > 8) return null;
  const ok = parts.every((p) => (p.includes(':') ? parseIpv6(p) !== null : parseIpv4(p) !== null || isHostname(p)));
  return ok ? parts : null;
}

function parseInRange(s: string, min: number, max: number): number | null {
  const t = s.trim();
  if (!/^\d{1,5}$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
}

/** Nome di interfaccia Linux (mai caratteri interpretati dalla shell). */
const IFACE_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,14}$/;

// ---------- file ----------

/** Nome per il commento: una sola riga. */
function cleanName(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim().slice(0, MAX_NAME);
}

/** Nomi dei file dei client: validi come nomi di interfaccia (≤ 15), unici e diversi da quello del server. */
export function fileNames(names: readonly string[], fallback = 'client'): string[] {
  const used = new Set(['wg0']);
  return names.map((name, i) => {
    const slug =
      name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 15).replace(/-+$/, '') ||
      `${fallback}${i + 1}`;
    let out = slug;
    for (let n = 2; used.has(out); n++) out = `${slug.slice(0, 14 - String(n).length)}-${n}`;
    used.add(out);
    return `${out}.conf`;
  });
}

/** Regole di inoltro e NAT del server: `-A` all'avvio, `-D` alla chiusura. */
function natRules(flag: '-A' | '-D', iface: string, net4: string, net6: string | null): string {
  const rules = (cmd: string, net: string) => [
    `${cmd} ${flag} FORWARD -i %i -j ACCEPT`,
    `${cmd} ${flag} FORWARD -o %i -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT`,
    `${cmd} -t nat ${flag} POSTROUTING -s ${net} -o ${iface} -j MASQUERADE`,
  ];
  return [...rules('iptables', net4), ...(net6 ? rules('ip6tables', net6) : [])].join('; ');
}

export function build(s: WgSettings, server: KeyPair, clients: readonly Client[]): BuildResult {
  const errors: WgError[] = [];
  const net4 = parseNetwork4(s.network4.trim());
  if (!net4) errors.push('network4');
  const net6 = s.network6.trim() === '' ? null : parseNetwork6(s.network6.trim());
  if (s.network6.trim() !== '' && !net6) errors.push('network6');
  if (clients.length === 0) errors.push('noClients');
  // server + client, esclusi indirizzo di rete e di broadcast
  if (clients.length > MAX_CLIENTS || (net4 && clients.length + 1 > 2 ** (32 - net4.prefix) - 2)) errors.push('tooMany');
  const host = endpointHost(s.endpoint);
  if (!host) errors.push('endpoint');
  const port = parseInRange(s.port, 1, 65535);
  if (port === null) errors.push('port');
  const dns = parseDns(s.dns);
  if (!dns) errors.push('dns');
  const custom = s.allowedMode === 'custom' ? parseAllowed(s.allowedCustom) : null;
  if (s.allowedMode === 'custom' && !custom) errors.push('allowed');
  const keepalive = s.keepalive.trim() === '' ? 0 : parseInRange(s.keepalive, 0, 65535);
  if (keepalive === null) errors.push('keepalive');
  if (s.nat && !IFACE_RE.test(s.iface)) errors.push('iface');
  if (!isKey(server.priv) || !isKey(server.pub)) errors.push('serverKey');
  if (!clients.every((c) => isKey(c.priv) && isKey(c.pub))) errors.push('clientKey');
  if (s.usePsk && !clients.every((c) => isKey(c.psk))) errors.push('psk');
  const privs = [server.priv, ...clients.map((c) => c.priv)].filter((k) => k !== '');
  const pubs = [server.pub, ...clients.map((c) => c.pub)].filter((k) => k !== '');
  if (new Set(privs).size !== privs.length || new Set(pubs).size !== pubs.length) errors.push('duplicateKey');
  if (errors.length || !net4 || !host || port === null || !dns || keepalive === null) return { ok: false, errors };

  const net4Text = `${formatIpv4(net4.base)}/${net4.prefix}`;
  const net6Text = net6 ? `${compressIpv6(net6.base)}/${net6.prefix}` : null;
  const allowed =
    s.allowedMode === 'full' ? ['0.0.0.0/0', '::/0'] : s.allowedMode === 'vpn' ? [net4Text, ...(net6Text ? [net6Text] : [])] : custom!;
  const names = clients.map((c, i) => cleanName(c.name) || `client${i + 1}`);
  const files = fileNames(names);

  const serverLines = ['[Interface]', `Address = ${[`${host4(net4, 1)}/${net4.prefix}`, ...(net6 ? [`${host6(net6, 1)}/${net6.prefix}`] : [])].join(', ')}`];
  serverLines.push(`ListenPort = ${port}`, `PrivateKey = ${server.priv}`);
  if (s.nat) {
    serverLines.push(`PostUp = ${natRules('-A', s.iface, net4Text, net6Text)}`, `PostDown = ${natRules('-D', s.iface, net4Text, net6Text)}`);
  }

  const clientFiles = clients.map((c, i): WgFile => {
    const a4 = host4(net4, i + 2);
    const a6 = net6 ? host6(net6, i + 2) : null;
    serverLines.push('', '[Peer]', `# ${names[i]}`, `PublicKey = ${c.pub}`);
    if (s.usePsk) serverLines.push(`PresharedKey = ${c.psk}`);
    serverLines.push(`AllowedIPs = ${[`${a4}/32`, ...(a6 ? [`${a6}/128`] : [])].join(', ')}`);

    const lines = ['[Interface]', `# ${names[i]}`, `PrivateKey = ${c.priv}`, `Address = ${[`${a4}/32`, ...(a6 ? [`${a6}/128`] : [])].join(', ')}`];
    if (dns.length) lines.push(`DNS = ${dns.join(', ')}`);
    lines.push('', '[Peer]', `PublicKey = ${server.pub}`);
    if (s.usePsk) lines.push(`PresharedKey = ${c.psk}`);
    lines.push(`Endpoint = ${host}:${port}`, `AllowedIPs = ${allowed.join(', ')}`);
    if (keepalive > 0) lines.push(`PersistentKeepalive = ${keepalive}`);
    return { name: files[i], client: names[i], text: lines.join('\n') + '\n' };
  });

  return { ok: true, server: { name: 'wg0.conf', client: '', text: serverLines.join('\n') + '\n' }, clients: clientFiles };
}
