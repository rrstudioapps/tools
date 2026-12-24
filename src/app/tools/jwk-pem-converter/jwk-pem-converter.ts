// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { bytesToBase64, tryBase64ToBytes } from '../../shared/base64';

export const MAX_INPUT_CHARS = 200_000;
export const MAX_KEYS = 50;

export type InputError = 'too-large' | 'unknown' | 'bad-json' | 'no-keys' | 'too-many';
export type KeyError =
  | 'not-object' | 'kty' | 'symmetric' | 'curve' | 'missing' | 'rsa-crt' | 'bad-key'
  | 'encrypted' | 'certificate' | 'pkcs1' | 'sec1' | 'openssh' | 'label' | 'algorithm' | 'unsupported';

export type Direction = 'to-pem' | 'to-jwk';

/** Chiave convertita. Le versioni private sono null se l'input era solo pubblico. */
export interface KeyResult {
  ok: true;
  /** Es. «RSA 2048», «EC P-256», «Ed25519». */
  type: string;
  publicPem: string;
  privatePem: string | null;
  publicJwk: Record<string, unknown>;
  privateJwk: Record<string, unknown> | null;
  thumbprint: string;
}

export type KeyOutcome = KeyResult | { ok: false; error: KeyError; detail: string };

export type Conversion = { ok: true; direction: Direction; keys: KeyOutcome[] } | { ok: false; error: InputError };

export interface Options {
  /** Aggiunge `kid` = impronta RFC 7638 alle JWK che non ne hanno uno. */
  addKid: boolean;
}

type Jwk = Record<string, unknown>;
type Family = 'RSA' | 'EC' | 'OKP';

class KeyFail extends Error {
  constructor(
    readonly code: KeyError,
    readonly detail = '',
  ) {
    super(code);
  }
}

/** Membri richiesti per l'impronta (RFC 7638 §3.2 e RFC 8037 §2), già in ordine alfabetico. */
const PUBLIC_MEMBERS: Record<Family, readonly string[]> = { RSA: ['e', 'kty', 'n'], EC: ['crv', 'kty', 'x', 'y'], OKP: ['crv', 'kty', 'x'] };
const PRIVATE_MEMBERS: Record<Family, readonly string[]> = { RSA: ['d', 'p', 'q', 'dp', 'dq', 'qi'], EC: ['d'], OKP: ['d'] };
/** Metadati dell'input che si conservano nella JWK. */
const METADATA = ['use', 'alg', 'kid'] as const;
const EC_CURVES = ['P-256', 'P-384', 'P-521'];

function algorithmFor(kty: Family, crv: string): AlgorithmIdentifier | RsaHashedImportParams | EcKeyImportParams {
  if (kty === 'RSA') return { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  if (kty === 'EC') return { name: 'ECDSA', namedCurve: crv };
  return { name: 'Ed25519' };
}

function familyOf(jwk: Jwk): { kty: Family; crv: string } {
  const kty = jwk['kty'];
  const crv = typeof jwk['crv'] === 'string' ? jwk['crv'] : '';
  if (kty === 'oct') throw new KeyFail('symmetric');
  if (kty !== 'RSA' && kty !== 'EC' && kty !== 'OKP') throw new KeyFail('kty', typeof kty === 'string' ? kty.slice(0, 40) : '');
  if ((kty === 'EC' && !EC_CURVES.includes(crv)) || (kty === 'OKP' && crv !== 'Ed25519')) throw new KeyFail('curve', crv.slice(0, 40));
  return { kty, crv };
}

function pick(src: Jwk, names: readonly string[]): Jwk {
  const out: Jwk = {};
  for (const n of names) out[n] = src[n];
  return out;
}

function requireMembers(jwk: Jwk, names: readonly string[], code: KeyError): void {
  for (const n of names) {
    const v = jwk[n];
    if (typeof v !== 'string' || !/^[A-Za-z0-9_-]+$/.test(v)) throw new KeyFail(code, n);
  }
}

/** Impronta SHA-256 della JWK canonica (RFC 7638), in base64url. */
export async function thumbprint(jwk: Jwk): Promise<string> {
  const { kty } = familyOf(jwk);
  const json = JSON.stringify(pick(jwk, PUBLIC_MEMBERS[kty]));
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
  return bytesToBase64(new Uint8Array(hash), true);
}

export function toPem(label: 'PUBLIC KEY' | 'PRIVATE KEY', der: Uint8Array): string {
  const lines = bytesToBase64(der).match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join('\n')}\n-----END ${label}-----\n`;
}

async function importKey(format: 'jwk' | 'spki' | 'pkcs8', data: Jwk | Uint8Array, kty: Family, crv: string, isPrivate: boolean): Promise<CryptoKey> {
  const usages: KeyUsage[] = [isPrivate ? 'sign' : 'verify'];
  try {
    return format === 'jwk'
      ? await crypto.subtle.importKey('jwk', data as JsonWebKey, algorithmFor(kty, crv), true, usages)
      : await crypto.subtle.importKey(format, data as BufferSource, algorithmFor(kty, crv), true, usages);
  } catch (e) {
    throw new KeyFail((e as Error).name === 'NotSupportedError' ? 'unsupported' : 'bad-key');
  }
}

const exportDer = async (format: 'spki' | 'pkcs8', key: CryptoKey): Promise<Uint8Array> => new Uint8Array(await crypto.subtle.exportKey(format, key));

/** Dalla JWK «pulita» (solo membri della chiave) a tutte le forme. */
async function build(material: Jwk, metadata: Jwk, priv: CryptoKey | null, options: Options): Promise<KeyResult> {
  const { kty, crv } = familyOf(material);
  const publicMaterial = pick(material, PUBLIC_MEMBERS[kty]);
  const pub = await importKey('jwk', publicMaterial, kty, crv, false);
  const print = await thumbprint(publicMaterial);
  const extra = { ...metadata };
  if (options.addKid && extra['kid'] === undefined) extra['kid'] = print;
  const ordered = (names: readonly string[]): Jwk => ({ kty, ...(crv && kty !== 'RSA' ? { crv } : {}), ...pick(material, names.filter((n) => n !== 'kty' && n !== 'crv')), ...extra });
  const size = kty === 'RSA' ? (pub.algorithm as RsaHashedKeyAlgorithm).modulusLength : 0;
  return {
    ok: true,
    type: kty === 'RSA' ? `RSA ${size}` : kty === 'EC' ? `EC ${crv}` : 'Ed25519',
    publicPem: toPem('PUBLIC KEY', await exportDer('spki', pub)),
    privatePem: priv ? toPem('PRIVATE KEY', await exportDer('pkcs8', priv)) : null,
    publicJwk: ordered(PUBLIC_MEMBERS[kty]),
    privateJwk: priv ? ordered([...PUBLIC_MEMBERS[kty], ...PRIVATE_MEMBERS[kty]]) : null,
    thumbprint: print,
  };
}

// ---------- JWK → PEM ----------

export async function fromJwk(value: unknown, options: Options): Promise<KeyResult> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new KeyFail('not-object');
  const jwk = value as Jwk;
  const { kty, crv } = familyOf(jwk);
  requireMembers(jwk, PUBLIC_MEMBERS[kty].filter((n) => n !== 'kty' && n !== 'crv'), 'missing');
  const isPrivate = jwk['d'] !== undefined;
  if (isPrivate) requireMembers(jwk, PRIVATE_MEMBERS[kty], kty === 'RSA' && jwk['d'] && !jwk['p'] ? 'rsa-crt' : 'missing');
  // solo i membri della chiave: `alg`, `use` e `key_ops` farebbero fallire l'importazione
  const names = isPrivate ? [...PUBLIC_MEMBERS[kty], ...PRIVATE_MEMBERS[kty]] : PUBLIC_MEMBERS[kty];
  const material = pick(jwk, names);
  const priv = isPrivate ? await importKey('jwk', material, kty, crv, true) : null;
  const metadata: Jwk = {};
  for (const m of METADATA) if (typeof jwk[m] === 'string') metadata[m] = jwk[m];
  return build(material, metadata, priv, options);
}

// ---------- PEM → JWK ----------

interface Tlv {
  tag: number;
  body: Uint8Array;
  /** Byte che seguono questo elemento. */
  rest: Uint8Array;
}

function readTlv(data: Uint8Array): Tlv {
  if (data.length < 2) throw new KeyFail('bad-key');
  let length = data[1];
  let offset = 2;
  if (length & 0x80) {
    const n = length & 0x7f;
    if (n === 0 || n > 3 || data.length < 2 + n) throw new KeyFail('bad-key');
    length = 0;
    for (let i = 0; i < n; i++) length = length * 256 + data[offset++];
  }
  if (offset + length > data.length) throw new KeyFail('bad-key');
  return { tag: data[0], body: data.subarray(offset, offset + length), rest: data.subarray(offset + length) };
}

function expectTag(data: Uint8Array, tag: number): Tlv {
  const t = readTlv(data);
  if (t.tag !== tag) throw new KeyFail('bad-key');
  return t;
}

const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

const OID_RSA = '2a864886f70d010101';
const OID_EC = '2a8648ce3d0201';
const OID_ED25519 = '2b6570';
const CURVE_OIDS: Record<string, string> = { '2a8648ce3d030107': 'P-256', '2b81040022': 'P-384', '2b81040023': 'P-521' };

/** Legge l'AlgorithmIdentifier di una struttura SPKI o PKCS#8. */
export function detectAlgorithm(der: Uint8Array, format: 'spki' | 'pkcs8'): { kty: Family; crv: string } {
  let inner = expectTag(der, 0x30).body;
  if (format === 'pkcs8') inner = expectTag(inner, 0x02).rest;
  const algorithm = expectTag(inner, 0x30).body;
  const oid = expectTag(algorithm, 0x06);
  const id = hex(oid.body);
  if (id === OID_RSA) return { kty: 'RSA', crv: '' };
  if (id === OID_ED25519) return { kty: 'OKP', crv: 'Ed25519' };
  if (id === OID_EC) {
    const crv = CURVE_OIDS[hex(expectTag(oid.rest, 0x06).body)];
    if (!crv) throw new KeyFail('curve');
    return { kty: 'EC', crv };
  }
  throw new KeyFail('algorithm');
}

const LABEL_ERRORS: Record<string, KeyError> = {
  'ENCRYPTED PRIVATE KEY': 'encrypted',
  CERTIFICATE: 'certificate',
  'RSA PRIVATE KEY': 'pkcs1',
  'RSA PUBLIC KEY': 'pkcs1',
  'EC PRIVATE KEY': 'sec1',
  'OPENSSH PRIVATE KEY': 'openssh',
};

export async function fromPem(label: string, body: string, options: Options): Promise<KeyResult> {
  if (/^Proc-Type:.*ENCRYPTED/m.test(body)) throw new KeyFail('encrypted');
  if (label !== 'PUBLIC KEY' && label !== 'PRIVATE KEY') throw new KeyFail(Object.hasOwn(LABEL_ERRORS, label) ? LABEL_ERRORS[label] : 'label', label.slice(0, 40));
  const der = tryBase64ToBytes(body);
  if (!der) throw new KeyFail('bad-key');
  const isPrivate = label === 'PRIVATE KEY';
  const format = isPrivate ? 'pkcs8' : 'spki';
  const { kty, crv } = detectAlgorithm(der, format);
  const key = await importKey(format, der, kty, crv, isPrivate);
  const exported = (await crypto.subtle.exportKey('jwk', key)) as unknown as Jwk;
  const names = isPrivate ? [...PUBLIC_MEMBERS[kty], ...PRIVATE_MEMBERS[kty]] : PUBLIC_MEMBERS[kty];
  return build(pick(exported, names), {}, isPrivate ? key : null, options);
}

// ---------- ingresso ----------

async function outcome(work: () => Promise<KeyResult>): Promise<KeyOutcome> {
  try {
    return await work();
  } catch (e) {
    return e instanceof KeyFail ? { ok: false, error: e.code, detail: e.detail } : { ok: false, error: 'bad-key', detail: '' };
  }
}

/** Riconosce JWK, JWKS, elenco di JWK o uno o più blocchi PEM e li converte. */
export async function convert(input: string, options: Options): Promise<Conversion> {
  if (input.length > MAX_INPUT_CHARS) return { ok: false, error: 'too-large' };
  const text = input.replace(/^\uFEFF/, '').trim();
  let direction: Direction;
  let tasks: (() => Promise<KeyResult>)[];
  if (text.startsWith('{') || text.startsWith('[')) {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return { ok: false, error: 'bad-json' };
    }
    const set = (value as { keys?: unknown })?.keys;
    const list: unknown[] = Array.isArray(value) ? value : Array.isArray(set) ? set : [value];
    direction = 'to-pem';
    tasks = list.map((k) => () => fromJwk(k, options));
  } else {
    const blocks = [...text.matchAll(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g)];
    if (blocks.length === 0) return { ok: false, error: 'unknown' };
    direction = 'to-jwk';
    // nei file .env o JSON gli a capo arrivano spesso come «\n» letterali
    tasks = blocks.map((b) => () => fromPem(b[1], b[2].replaceAll('\\r', '').replaceAll('\\n', '\n'), options));
  }
  if (tasks.length === 0) return { ok: false, error: 'no-keys' };
  if (tasks.length > MAX_KEYS) return { ok: false, error: 'too-many' };
  const keys: KeyOutcome[] = [];
  for (const task of tasks) keys.push(await outcome(task));
  return { ok: true, direction, keys };
}

/** Le sole chiavi pubbliche, per il link condivisibile; vuoto se c'è qualcosa di privato o non letto. */
export function shareableJwks(result: Conversion | null): string {
  if (!result?.ok) return '';
  const jwks: Record<string, unknown>[] = [];
  for (const k of result.keys) {
    if (!k.ok || k.privateJwk) return '';
    jwks.push(k.publicJwk);
  }
  return JSON.stringify(jwks.length === 1 ? jwks[0] : { keys: jwks });
}
