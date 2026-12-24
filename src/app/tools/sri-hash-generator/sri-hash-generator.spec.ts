// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { buildTag, integrityValue, isCrossOriginUrl, parseIntegrity, sriHashes, verifyIntegrity } from './sri-hash-generator';

const enc = (s: string) => new TextEncoder().encode(s);
// esempio della specifica W3C SRI e di MDN
const HELLO = "alert('Hello, world.');";
const HELLO_384 = 'H8BRh8j48O9oYatfu5AZzq6A9RINhZO5H16dQZngK7T62em8MUt1FLm52t+eX6xO';
const HELLO_256 = 'qznLcsROx4GACP2dm0UCKCzCG+HiZ1guq6ZZDob/Tng=';

describe('sri-hash-generator', () => {
  it('calcola i vettori noti', async () => {
    const h = await sriHashes(enc(HELLO));
    expect(h.sha384).toBe(HELLO_384);
    expect(h.sha256).toBe(HELLO_256);
    // FIPS 180: SHA-256 e SHA-512 di «abc»
    const abc = await sriHashes(enc('abc'));
    expect(abc.sha256).toBe('ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=');
    expect(abc.sha512).toBe('3a81oZNherrMQXNJriBBMRLm+k6JqX6iCp7u5ktV05ohkpkqJ0/BqDa6PCOj/uu9RU1EI2Q86A4qmslPpUyknw==');
  });

  it('compone l\'attributo in ordine di forza', () => {
    const h = { sha256: 'a', sha384: 'b', sha512: 'c' };
    expect(integrityValue(h, ['sha512', 'sha256'])).toBe('sha256-a sha512-c');
    expect(integrityValue(h, [])).toBe('');
  });

  it('scrive i tag con l\'indirizzo protetto', () => {
    expect(buildTag('script', 'https://x.test/a.js?a=1&b="2"', 'sha384-x', 'anonymous')).toBe(
      '<script src="https://x.test/a.js?a=1&amp;b=&quot;2&quot;" integrity="sha384-x" crossorigin="anonymous"></script>',
    );
    expect(buildTag('style', ' a.css ', 'sha384-x', 'none')).toBe('<link rel="stylesheet" href="a.css" integrity="sha384-x">');
    expect(buildTag('preload', 'a.css?v=2', 'i', 'none')).toContain('as="style"');
    expect(buildTag('preload', 'a.js', 'i', 'none')).toContain('as="script"');
    expect(buildTag('module', '', 'i', 'use-credentials')).toContain('type="module" src="https://example.com/script.js"');
    expect(buildTag('modulepreload', 'm.js', 'i', 'none')).toContain('rel="modulepreload"');
  });

  it('riconosce gli indirizzi di un altro host', () => {
    expect(isCrossOriginUrl('https://cdn.test/a.js')).toBe(true);
    expect(isCrossOriginUrl('//cdn.test/a.js')).toBe(true);
    expect(isCrossOriginUrl('/js/a.js')).toBe(false);
  });

  it('legge attributi, tag interi e opzioni', () => {
    expect(parseIntegrity(`<script src="a" integrity="sha384-${HELLO_384}" crossorigin></script>`)).toEqual([{ algo: 'sha384', value: HELLO_384 }]);
    expect(parseIntegrity(`"sha256-abc=?foo md5-zz SHA512-d_-"`)).toEqual([
      { algo: 'sha256', value: 'abc' },
      { algo: 'sha512', value: 'd/+' },
    ]);
    expect(parseIntegrity('<script src="sha256-abc"></script>')).toEqual([]);
    expect(parseIntegrity('sha1-abc ciao')).toEqual([]);
  });

  it('verifica solo l\'algoritmo più forte', async () => {
    const h = await sriHashes(enc(HELLO));
    expect(verifyIntegrity(`sha384-${HELLO_384}`, h)).toEqual({ ok: true, algo: 'sha384' });
    expect(verifyIntegrity(`sha256-${HELLO_256} sha384-AAAA`, h)).toEqual({ ok: false, algo: 'sha384' });
    expect(verifyIntegrity(`sha256-AAAA sha256-${HELLO_256}`, h)?.ok).toBe(true);
    expect(verifyIntegrity('niente', h)).toBeNull();
  });
});
