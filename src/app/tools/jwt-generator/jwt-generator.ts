// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Generazione e firma di JWT (RFC 7519, firma JWS RFC 7515) con WebCrypto, tutto nel browser.
 * Supporta HS256/384/512 (segreto condiviso), RS256 (RSASSA-PKCS1-v1_5) ed ES256 (ECDSA P-256).
 * La base64url è riscritta qui di proposito: lo strumento non dipende dal decodificatore.
 */

export const ALGS = ['HS256', 'HS384', 'HS512', 'RS256', 'ES256'] as const;
export type Alg = (typeof ALGS)[number];
export type AlgFamily = 'hmac' | 'rsa' | 'ec';

export function algFamily(alg: Alg): AlgFamily {
  return alg.startsWith('HS') ? 'hmac' : alg === 'RS256' ? 'rsa' : 'ec';
}

const HMAC_HASH: Record<string, string> = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' };

/** Codici di errore della logica; la pagina li traduce. */
export type JwtError =
  | 'headerJson'
  | 'headerObject'
  | 'payloadJson'
  | 'payloadObject'
  | 'algMismatch'
  | 'secretEmpty'
  | 'secretEncoding'
  | 'keyMissing'
  | 'keyFormat'
  | 'keyInvalid'
  | 'noCrypto';

/* --- base64url --- */

export function base64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64urlEncodeText(text: string): string {
  return base64urlEncode(new TextEncoder().encode(text));
}

/** Decodifica base64url (accetta anche base64 normale e il riempimento «=»); null se non valida. */
export function base64urlDecode(text: string): Uint8Array<ArrayBuffer> | null {
  const clean = text.replace(/\s+/g, '').replace(/=+$/, '');
  if (!/^[A-Za-z0-9_+/-]*$/.test(clean) || clean.length % 4 === 1) return null;
  const b64 = clean.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/* --- JSON --- */

export type ParsedJson = { ok: true; value: Record<string, unknown> } | { ok: false; error: 'json' | 'object' };

/** Legge un testo JSON che deve essere un oggetto (non un array, un numero o null). */
export function parseJsonObject(text: string): ParsedJson {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return { ok: false, error: 'object' };
  return { ok: true, value: value as Record<string, unknown> };
}

export function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

/** Imposta (o sostituisce) un claim nel testo JSON del payload; null se il testo non è un oggetto JSON valido. */
export function setClaim(payloadText: string, name: string, value: unknown): string | null {
  const parsed = parseJsonObject(payloadText);
  if (!parsed.ok) return null;
  return formatJson({ ...parsed.value, [name]: value });
}

/** Imposta l'algoritmo nell'header JSON; null se il testo non è un oggetto JSON valido. */
export function setHeaderAlg(headerText: string, alg: Alg): string | null {
  const parsed = parseJsonObject(headerText);
  if (!parsed.ok) return null;
  return formatJson({ ...parsed.value, alg });
}

/* --- tempo --- */

export type TimeUnit = 'minutes' | 'hours' | 'days';
const UNIT_SECONDS: Record<TimeUnit, number> = { minutes: 60, hours: 3600, days: 86400 };
export const MAX_OFFSET = 100_000;

/** Secondi Unix di «adesso + n unità»; null se n non è un intero da 1 a 100000. */
export function expiresAt(nowSeconds: number, n: number, unit: TimeUnit): number | null {
  if (!Number.isInteger(n) || n < 1 || n > MAX_OFFSET) return null;
  return Math.floor(nowSeconds) + n * UNIT_SECONDS[unit];
}

/** Identificatore casuale (UUID v4) dal generatore sicuro del browser. */
export function randomJti(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* --- PEM --- */

export function derToPem(der: Uint8Array, label: string): string {
  const b64 = btoa(String.fromCharCode(...der));
  return `-----BEGIN ${label}-----\n${b64.match(/.{1,64}/g)?.join('\n') ?? ''}\n-----END ${label}-----\n`;
}

export type PemResult = { ok: true; der: Uint8Array<ArrayBuffer> } | { ok: false; error: 'keyMissing' | 'keyFormat' | 'keyInvalid' };

/** Estrae i byte DER da una chiave privata PEM in formato PKCS8 («BEGIN PRIVATE KEY»). */
export function pkcs8FromPem(pem: string): PemResult {
  const text = pem.trim();
  if (text === '') return { ok: false, error: 'keyMissing' };
  const m = /^-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----$/.exec(text);
  if (!m) return { ok: false, error: 'keyInvalid' };
  if (m[1] !== 'PRIVATE KEY') return { ok: false, error: 'keyFormat' };
  const der = base64urlDecode(m[2]);
  return der && der.length > 0 ? { ok: true, der } : { ok: false, error: 'keyInvalid' };
}

/* --- firma --- */

export type SigningKey = { secret: Uint8Array<ArrayBuffer> } | { privatePem: string };

function subtle(): SubtleCrypto | null {
  return typeof crypto !== 'undefined' && crypto.subtle ? crypto.subtle : null;
}

export type SignResult = { ok: true; signature: string } | { ok: false; error: JwtError };

/** Firma i byte di `header.payload` già codificati e restituisce la firma in base64url. */
export async function signInput(alg: Alg, signingInput: string, key: SigningKey): Promise<SignResult> {
  const s = subtle();
  if (!s) return { ok: false, error: 'noCrypto' };
  const data = new TextEncoder().encode(signingInput);
  try {
    if (algFamily(alg) === 'hmac') {
      if (!('secret' in key)) return { ok: false, error: 'secretEmpty' };
      if (key.secret.length === 0) return { ok: false, error: 'secretEmpty' };
      const k = await s.importKey('raw', key.secret, { name: 'HMAC', hash: HMAC_HASH[alg] }, false, ['sign']);
      return { ok: true, signature: base64urlEncode(new Uint8Array(await s.sign('HMAC', k, data))) };
    }
    if (!('privatePem' in key)) return { ok: false, error: 'keyMissing' };
    const pem = pkcs8FromPem(key.privatePem);
    if (!pem.ok) return pem;
    if (alg === 'RS256') {
      const k = await s.importKey('pkcs8', pem.der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
      return { ok: true, signature: base64urlEncode(new Uint8Array(await s.sign({ name: 'RSASSA-PKCS1-v1_5' }, k, data))) };
    }
    const k = await s.importKey('pkcs8', pem.der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    // WebCrypto restituisce già r||s a lunghezza fissa, il formato richiesto da JWS (non DER)
    return { ok: true, signature: base64urlEncode(new Uint8Array(await s.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, data))) };
  } catch {
    return { ok: false, error: 'keyInvalid' };
  }
}

export type TokenResult = { ok: true; header: string; payload: string; signature: string; token: string } | { ok: false; error: JwtError };

/**
 * Costruisce il token: header e payload sono ricompattati con JSON.stringify, l'`alg` dell'header
 * deve coincidere con quello scelto.
 */
export async function buildToken(alg: Alg, headerText: string, payloadText: string, key: SigningKey): Promise<TokenResult> {
  const h = parseJsonObject(headerText);
  if (!h.ok) return { ok: false, error: h.error === 'json' ? 'headerJson' : 'headerObject' };
  const p = parseJsonObject(payloadText);
  if (!p.ok) return { ok: false, error: p.error === 'json' ? 'payloadJson' : 'payloadObject' };
  if (h.value['alg'] !== alg) return { ok: false, error: 'algMismatch' };
  const header = base64urlEncodeText(JSON.stringify(h.value));
  const payload = base64urlEncodeText(JSON.stringify(p.value));
  const sig = await signInput(alg, `${header}.${payload}`, key);
  if (!sig.ok) return sig;
  return { ok: true, header, payload, signature: sig.signature, token: `${header}.${payload}.${sig.signature}` };
}

/** Segreto HMAC dal testo: UTF-8 oppure base64url. */
export function secretBytes(text: string, isBase64url: boolean): Uint8Array<ArrayBuffer> | null {
  return isBase64url ? base64urlDecode(text.trim()) : new TextEncoder().encode(text);
}

/* --- chiavi di prova --- */

export interface KeyPair {
  privatePem: string;
  publicPem: string;
}

/** Genera una coppia di chiavi di prova (RSA 2048 per RS256, EC P-256 per ES256), con chiave privata PKCS8 e pubblica SPKI in PEM. */
export async function generateKeyPair(alg: 'RS256' | 'ES256'): Promise<KeyPair | null> {
  const s = subtle();
  if (!s) return null;
  const pair =
    alg === 'RS256'
      ? await s.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
      : await s.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const priv = new Uint8Array(await s.exportKey('pkcs8', pair.privateKey));
  const pub = new Uint8Array(await s.exportKey('spki', pair.publicKey));
  return { privatePem: derToPem(priv, 'PRIVATE KEY'), publicPem: derToPem(pub, 'PUBLIC KEY') };
}

/** Ricava la chiave pubblica PEM da una privata PKCS8 (via JWK); null se non si riesce. */
export async function publicPemFromPrivate(alg: 'RS256' | 'ES256', privatePem: string): Promise<string | null> {
  const s = subtle();
  const pem = pkcs8FromPem(privatePem);
  if (!s || !pem.ok) return null;
  try {
    const algorithm = alg === 'RS256' ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } : { name: 'ECDSA', namedCurve: 'P-256' };
    const priv = await s.importKey('pkcs8', pem.der, algorithm, true, ['sign']);
    const jwk = await s.exportKey('jwk', priv);
    const pubJwk: JsonWebKey = alg === 'RS256' ? { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true } : { kty: 'EC', crv: jwk.crv, x: jwk.x, y: jwk.y, ext: true };
    const pub = await s.importKey('jwk', pubJwk, algorithm, true, ['verify']);
    return derToPem(new Uint8Array(await s.exportKey('spki', pub)), 'PUBLIC KEY');
  } catch {
    return null;
  }
}
