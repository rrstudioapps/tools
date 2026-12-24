// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { createPublicKey, generateKeyPairSync, type KeyPairKeyObjectResult } from 'node:crypto';
import { MAX_INPUT_CHARS, convert, shareableJwks, thumbprint, type Conversion, type KeyResult } from './jwk-pem-converter';

/** RFC 7638 §3.1. */
const RFC7638 = {
  kty: 'RSA',
  n: '0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw',
  e: 'AQAB',
  alg: 'RS256',
  kid: '2011-04-29',
};
/** RFC 8037 appendice A.2/A.3. */
const RFC8037 = { kty: 'OKP', crv: 'Ed25519', x: '11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo' };

const NO_KID = { addKid: false };

function keys(c: Conversion): KeyResult[] {
  if (!c.ok) throw new Error(c.error);
  return c.keys.map((k) => {
    if (!k.ok) throw new Error(k.error + ' ' + k.detail);
    return k;
  });
}
async function keyError(input: string): Promise<string> {
  const c = await convert(input, NO_KID);
  if (!c.ok) return c.error;
  const k = c.keys[0];
  return k.ok ? '' : k.error;
}

const pems = (p: KeyPairKeyObjectResult) => ({
  pub: p.publicKey.export({ type: 'spki', format: 'pem' }) as string,
  priv: p.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
});

describe('jwk-pem-converter: vettori delle RFC', () => {
  it('impronta RFC 7638 e RFC 8037', async () => {
    expect(await thumbprint(RFC7638)).toBe('NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs');
    expect(await thumbprint(RFC8037)).toBe('kPrK_qmxVWaYVA9wwBF6Iuo3vVzz7TxHCTwXBygrS4k');
  });

  it('JWK RSA della RFC in PEM uguale a quello di Node, con i metadati conservati', async () => {
    const [k] = keys(await convert(JSON.stringify(RFC7638), NO_KID));
    expect(k.type).toBe('RSA 2048');
    expect(k.publicPem).toBe(createPublicKey({ key: RFC7638, format: 'jwk' }).export({ type: 'spki', format: 'pem' }));
    expect(k.privatePem).toBeNull();
    expect(k.publicJwk).toEqual(RFC7638);
  });
});

describe('jwk-pem-converter: andata e ritorno', () => {
  const pairs: [string, () => KeyPairKeyObjectResult][] = [
    ['RSA 2048', () => generateKeyPairSync('rsa', { modulusLength: 2048 })],
    ['EC P-256', () => generateKeyPairSync('ec', { namedCurve: 'prime256v1' })],
    ['EC P-384', () => generateKeyPairSync('ec', { namedCurve: 'secp384r1' })],
    ['EC P-521', () => generateKeyPairSync('ec', { namedCurve: 'secp521r1' })],
    ['Ed25519', () => generateKeyPairSync('ed25519')],
  ];
  it.each(pairs)('%s', async (type, make) => {
    const pair = make();
    const { pub, priv } = pems(pair);
    const [fromPrivate] = keys(await convert(priv, NO_KID));
    expect(fromPrivate.type).toBe(type);
    expect(fromPrivate.publicPem).toBe(pub);
    expect(createPublicKey(fromPrivate.privatePem!).export({ type: 'spki', format: 'pem' })).toBe(pub);
    expect(fromPrivate.privateJwk).toMatchObject(pair.privateKey.export({ format: 'jwk' }));
    expect(fromPrivate.publicJwk['d']).toBeUndefined();
    const [back] = keys(await convert(JSON.stringify(fromPrivate.privateJwk), NO_KID));
    expect(back.privateJwk).toEqual(fromPrivate.privateJwk);
    const [fromPublic] = keys(await convert(pub, NO_KID));
    expect(fromPublic.privateJwk).toBeNull();
    expect(fromPublic.thumbprint).toBe(fromPrivate.thumbprint);
  });

  it('JWKS, elenco, più blocchi PEM, «\\n» letterali e kid aggiunto', async () => {
    const set = keys(await convert(JSON.stringify({ keys: [RFC7638, RFC8037] }), { addKid: true }));
    expect(set.map((k) => k.publicJwk['kid'])).toEqual(['2011-04-29', 'kPrK_qmxVWaYVA9wwBF6Iuo3vVzz7TxHCTwXBygrS4k']);
    expect(keys(await convert(JSON.stringify([RFC8037]), NO_KID))).toHaveLength(1);
    expect(keys(await convert(set[0].publicPem + set[1].publicPem, NO_KID))).toHaveLength(2);
    expect(keys(await convert(set[1].publicPem.replaceAll('\n', '\\n'), NO_KID))[0].publicJwk).toEqual(RFC8037);
  });
});

describe('jwk-pem-converter: errori e link', () => {
  it('ingresso non valido', async () => {
    expect(await keyError('ciao')).toBe('unknown');
    expect(await keyError('{')).toBe('bad-json');
    expect(await keyError('{"keys":[]}')).toBe('no-keys');
    expect(await keyError(JSON.stringify(Array(51).fill(RFC8037)))).toBe('too-many');
    expect(await keyError('x'.repeat(MAX_INPUT_CHARS + 1))).toBe('too-large');
  });

  it('chiavi non convertibili', async () => {
    expect(await keyError('[1]')).toBe('not-object');
    expect(await keyError('{"kty":"oct","k":"AAAA"}')).toBe('symmetric');
    expect(await keyError('{"kty":"XYZ"}')).toBe('kty');
    expect(await keyError('{"kty":"EC","crv":"secp256k1","x":"a","y":"b"}')).toBe('curve');
    expect(await keyError('{"kty":"RSA","e":"AQAB"}')).toBe('missing');
    expect(await keyError(JSON.stringify({ ...RFC7638, d: 'AAAA' }))).toBe('rsa-crt');
    expect(await keyError('{"kty":"EC","crv":"P-256","x":"AAAA","y":"AAAA"}')).toBe('bad-key');
    for (const [label, code] of [['CERTIFICATE', 'certificate'], ['RSA PRIVATE KEY', 'pkcs1'], ['EC PRIVATE KEY', 'sec1'], ['ENCRYPTED PRIVATE KEY', 'encrypted'], ['OPENSSH PRIVATE KEY', 'openssh'], ['FOO', 'label'], ['PUBLIC KEY', 'bad-key']]) {
      expect(await keyError(`-----BEGIN ${label}-----\nAAAA\n-----END ${label}-----`)).toBe(code);
    }
    const secp = pems(generateKeyPairSync('ec', { namedCurve: 'secp256k1' }));
    expect(await keyError(secp.pub)).toBe('curve');
    expect(await keyError(pems(generateKeyPairSync('x25519')).pub)).toBe('algorithm');
  });

  it('nel link finiscono solo chiavi pubbliche', async () => {
    expect(JSON.parse(shareableJwks(await convert(JSON.stringify(RFC8037), NO_KID)))).toEqual(RFC8037);
    const { priv } = pems(generateKeyPairSync('ed25519'));
    expect(shareableJwks(await convert(priv, NO_KID))).toBe('');
    expect(shareableJwks(await convert(JSON.stringify([RFC8037, { kty: 'oct', k: 'AAAA' }]), NO_KID))).toBe('');
    expect(shareableJwks(null)).toBe('');
  });
});
