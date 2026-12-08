// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  base64urlDecode, base64urlEncode, base64urlEncodeText, buildToken, derToPem, expiresAt, generateKeyPair, parseJsonObject, pkcs8FromPem,
  publicPemFromPrivate, randomJti, secretBytes, setClaim, setHeaderAlg, signInput,
} from './jwt-generator';

// RFC 7515, appendice A.1 (e RFC 7519, par. 3.1): HS256 con questo header e payload esatti (compresi a capo e spazi)
const RFC_HEADER = '{"typ":"JWT",\r\n "alg":"HS256"}';
const RFC_PAYLOAD = '{"iss":"joe",\r\n "exp":1300819380,\r\n "http://example.com/is_root":true}';
const RFC_INPUT =
  'eyJ0eXAiOiJKV1QiLA0KICJhbGciOiJIUzI1NiJ9.eyJpc3MiOiJqb2UiLA0KICJleHAiOjEzMDA4MTkzODAsDQogImh0dHA6Ly9leGFtcGxlLmNvbS9pc19yb290Ijp0cnVlfQ';
const RFC_KEY = 'AyM1SysPpbyDfgZld3umj1qzKObwVMkoqQ-EstJQLr_T-1qS0gZH75aKtMN3Yj0iPS4hcgUuTwjAzZr1Z9CAow';
const RFC_SIG = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

function pemBytes(pem: string): Uint8Array<ArrayBuffer> {
  const r = pkcs8FromPem(pem);
  if (!r.ok) throw new Error('PEM non valido');
  return r.der;
}

describe('base64url', () => {
  it('codifica senza riempimento e con - e _', () => {
    expect(base64urlEncode(new Uint8Array([0xfb, 0xff, 0xfe]))).toBe('-__-');
    expect(base64urlEncode(new Uint8Array([1]))).toBe('AQ');
    expect(base64urlEncodeText('{"alg":"HS256"}')).toBe('eyJhbGciOiJIUzI1NiJ9');
    expect(base64urlEncodeText('è€😀')).toBe('w6jigqzwn5iA');
  });

  it('decodifica base64url, base64 e riempimento; rifiuta il resto', () => {
    expect(Array.from(base64urlDecode('-__-') ?? [])).toEqual([0xfb, 0xff, 0xfe]);
    expect(Array.from(base64urlDecode('+//+') ?? [])).toEqual([0xfb, 0xff, 0xfe]);
    expect(Array.from(base64urlDecode('AQ==') ?? [])).toEqual([1]);
    expect(base64urlDecode('')).toEqual(new Uint8Array(0));
    expect(base64urlDecode('A')).toBeNull();
    expect(base64urlDecode('ab!d')).toBeNull();
  });

  it('round trip su byte qualsiasi, anche lunghi', () => {
    const bytes = new Uint8Array(70000).map((_, i) => (i * 31) % 256);
    expect(base64urlDecode(base64urlEncode(bytes))).toEqual(bytes);
  });
});

describe('HS256: vettori noti', () => {
  it('RFC 7515 A.1: input e firma esatti', async () => {
    expect(`${base64urlEncodeText(RFC_HEADER)}.${base64urlEncodeText(RFC_PAYLOAD)}`).toBe(RFC_INPUT);
    const key = secretBytes(RFC_KEY, true);
    expect(key).not.toBeNull();
    const res = await signInput('HS256', RFC_INPUT, { secret: key! });
    expect(res).toEqual({ ok: true, signature: RFC_SIG });
  });

  it('token classico di esempio (secret «your-256-bit-secret»)', async () => {
    const res = await buildToken('HS256', '{"alg":"HS256","typ":"JWT"}', '{"sub":"1234567890","name":"John Doe","iat":1516239022}', {
      secret: secretBytes('your-256-bit-secret', false)!,
    });
    expect(res.ok && res.token).toBe(
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c',
    );
  });

  it('HS384 e HS512 coincidono con HMAC calcolato a parte', async () => {
    const secret = new TextEncoder().encode('chiave');
    for (const [alg, hash] of [['HS384', 'SHA-384'], ['HS512', 'SHA-512']] as const) {
      const res = await buildToken(alg, `{"alg":"${alg}"}`, '{"a":1}', { secret });
      const k = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash }, false, ['sign']);
      const sig = base64urlEncode(new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(res.ok ? `${res.header}.${res.payload}` : ''))));
      expect(res.ok && res.signature).toBe(sig);
      expect(res.ok && base64urlDecode(res.signature)?.length).toBe(alg === 'HS384' ? 48 : 64);
    }
  });
});

describe('buildToken: validazione', () => {
  const secret = { secret: new TextEncoder().encode('s') };

  it('header e payload non JSON o non oggetti', async () => {
    expect(await buildToken('HS256', '{', '{}', secret)).toEqual({ ok: false, error: 'headerJson' });
    expect(await buildToken('HS256', '[1]', '{}', secret)).toEqual({ ok: false, error: 'headerObject' });
    expect(await buildToken('HS256', '{"alg":"HS256"}', 'null', secret)).toEqual({ ok: false, error: 'payloadObject' });
    expect(await buildToken('HS256', '{"alg":"HS256"}', '{"a":', secret)).toEqual({ ok: false, error: 'payloadJson' });
    expect(await buildToken('HS256', '{"alg":"HS256"}', '"testo"', secret)).toEqual({ ok: false, error: 'payloadObject' });
  });

  it('alg dell\'header diverso da quello scelto', async () => {
    expect(await buildToken('HS384', '{"alg":"HS256"}', '{}', secret)).toEqual({ ok: false, error: 'algMismatch' });
    expect(await buildToken('HS256', '{"typ":"JWT"}', '{}', secret)).toEqual({ ok: false, error: 'algMismatch' });
    expect(await buildToken('HS256', '{"alg":"none"}', '{}', secret)).toEqual({ ok: false, error: 'algMismatch' });
  });

  it('segreto vuoto o di tipo sbagliato', async () => {
    expect(await buildToken('HS256', '{"alg":"HS256"}', '{}', { secret: new Uint8Array(0) })).toEqual({ ok: false, error: 'secretEmpty' });
    expect(await buildToken('HS256', '{"alg":"HS256"}', '{}', { privatePem: 'x' })).toEqual({ ok: false, error: 'secretEmpty' });
    expect(await buildToken('RS256', '{"alg":"RS256"}', '{}', secret)).toEqual({ ok: false, error: 'keyMissing' });
  });

  it('il segreto base64url non valido dà null', () => {
    expect(secretBytes('!!!', true)).toBeNull();
    expect(secretBytes('  ', false)?.length).toBe(2);
  });

  it('il token ha tre parti e il payload si legge indietro', async () => {
    const res = await buildToken('HS256', '{ "alg" : "HS256" }', '{ "n": "è€" }', secret);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const parts = res.token.split('.');
    expect(parts.length).toBe(3);
    expect(new TextDecoder().decode(base64urlDecode(parts[1])!)).toBe('{"n":"è€"}');
  });
});

describe('PEM', () => {
  it('accetta PKCS8 e rifiuta altri formati', () => {
    const der = new Uint8Array([1, 2, 3, 4]);
    expect(pkcs8FromPem(derToPem(der, 'PRIVATE KEY'))).toEqual({ ok: true, der });
    expect(pkcs8FromPem('')).toEqual({ ok: false, error: 'keyMissing' });
    expect(pkcs8FromPem('ciao')).toEqual({ ok: false, error: 'keyInvalid' });
    expect(pkcs8FromPem(derToPem(der, 'RSA PRIVATE KEY'))).toEqual({ ok: false, error: 'keyFormat' });
    expect(pkcs8FromPem(derToPem(der, 'PUBLIC KEY'))).toEqual({ ok: false, error: 'keyFormat' });
    expect(pkcs8FromPem('-----BEGIN PRIVATE KEY-----\n!!!\n-----END PRIVATE KEY-----')).toEqual({ ok: false, error: 'keyInvalid' });
  });

  it('una PEM sbagliata ma ben formata dà keyInvalid alla firma', async () => {
    const bad = derToPem(new Uint8Array([1, 2, 3, 4]), 'PRIVATE KEY');
    expect(await buildToken('RS256', '{"alg":"RS256"}', '{}', { privatePem: bad })).toEqual({ ok: false, error: 'keyInvalid' });
    expect(await buildToken('ES256', '{"alg":"ES256"}', '{}', { privatePem: bad })).toEqual({ ok: false, error: 'keyInvalid' });
  });
});

describe('RS256 ed ES256 con chiavi generate', () => {
  it('ES256: firma verificabile con la chiave pubblica, 64 byte (r||s)', async () => {
    const pair = await generateKeyPair('ES256');
    expect(pair).not.toBeNull();
    expect(pair!.publicPem).toMatch(/^-----BEGIN PUBLIC KEY-----\n/);
    expect(pair!.privatePem).toMatch(/^-----BEGIN PRIVATE KEY-----\n/);
    const res = await buildToken('ES256', '{"alg":"ES256","typ":"JWT"}', '{"sub":"x"}', { privatePem: pair!.privatePem });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const sig = base64urlDecode(res.signature)!;
    expect(sig.length).toBe(64);
    const pub = await crypto.subtle.importKey('spki', pemBytes(pair!.publicPem.replaceAll('PUBLIC', 'PRIVATE')), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, sig, new TextEncoder().encode(`${res.header}.${res.payload}`));
    expect(ok).toBe(true);
  });

  it('RS256: firma verificabile, 256 byte, ed è deterministica', async () => {
    const pair = await generateKeyPair('RS256');
    expect(pair).not.toBeNull();
    const a = await buildToken('RS256', '{"alg":"RS256"}', '{"sub":"x"}', { privatePem: pair!.privatePem });
    const b = await buildToken('RS256', '{"alg":"RS256"}', '{"sub":"x"}', { privatePem: pair!.privatePem });
    expect(a.ok && b.ok && a.token === b.token).toBe(true);
    if (!a.ok) return;
    const sig = base64urlDecode(a.signature)!;
    expect(sig.length).toBe(256);
    const pub = await crypto.subtle.importKey('spki', pemBytes(pair!.publicPem.replaceAll('PUBLIC', 'PRIVATE')), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    expect(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', pub, sig, new TextEncoder().encode(`${a.header}.${a.payload}`))).toBe(true);
  });

  it('una chiave EC con RS256 (e viceversa) dà keyInvalid', async () => {
    const ec = await generateKeyPair('ES256');
    expect(await buildToken('RS256', '{"alg":"RS256"}', '{}', { privatePem: ec!.privatePem })).toEqual({ ok: false, error: 'keyInvalid' });
  });

  it('ricava la chiave pubblica da una privata importata', async () => {
    for (const alg of ['ES256', 'RS256'] as const) {
      const pair = await generateKeyPair(alg);
      expect(await publicPemFromPrivate(alg, pair!.privatePem)).toBe(pair!.publicPem);
    }
    expect(await publicPemFromPrivate('ES256', 'non è una chiave')).toBeNull();
  });
});

describe('claim rapidi', () => {
  it('setClaim aggiunge e sostituisce mantenendo gli altri', () => {
    expect(JSON.parse(setClaim('{"a":1}', 'iss', 'me')!)).toEqual({ a: 1, iss: 'me' });
    expect(JSON.parse(setClaim('{"iat":1,"b":2}', 'iat', 5)!)).toEqual({ iat: 5, b: 2 });
    expect(setClaim('{"a":', 'iss', 'me')).toBeNull();
    expect(setClaim('[1]', 'iss', 'me')).toBeNull();
    expect(setClaim('{}', 'aud', 'x')).toBe('{\n  "aud": "x"\n}');
  });

  it('setHeaderAlg cambia solo alg', () => {
    expect(JSON.parse(setHeaderAlg('{"alg":"HS256","typ":"JWT","kid":"1"}', 'ES256')!)).toEqual({ alg: 'ES256', typ: 'JWT', kid: '1' });
    expect(setHeaderAlg('{', 'HS256')).toBeNull();
  });

  it('expiresAt: tra N minuti, ore, giorni', () => {
    expect(expiresAt(1000, 30, 'minutes')).toBe(1000 + 1800);
    expect(expiresAt(1000, 2, 'hours')).toBe(1000 + 7200);
    expect(expiresAt(1000.9, 7, 'days')).toBe(1000 + 604800);
    expect(expiresAt(0, 0, 'days')).toBeNull();
    expect(expiresAt(0, -1, 'days')).toBeNull();
    expect(expiresAt(0, 1.5, 'hours')).toBeNull();
    expect(expiresAt(0, 100001, 'minutes')).toBeNull();
    expect(expiresAt(0, NaN, 'minutes')).toBeNull();
  });

  it('randomJti è un UUID v4 diverso a ogni chiamata', () => {
    const a = randomJti();
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(randomJti()).not.toBe(a);
  });
});

describe('parseJsonObject', () => {
  it('distingue errore di sintassi e tipo', () => {
    expect(parseJsonObject('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseJsonObject('')).toEqual({ ok: false, error: 'json' });
    expect(parseJsonObject('12')).toEqual({ ok: false, error: 'object' });
    expect(parseJsonObject('[]')).toEqual({ ok: false, error: 'object' });
  });
});
