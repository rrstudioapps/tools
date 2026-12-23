// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { BASE58_MAX_BYTES, decode, encode, parseHexInput, bytesToUtf8, lineWidthOption, wrapLines, type Variant } from './base-n-encoder';

const t = (s: string) => new TextEncoder().encode(s);
const enc = async (v: Variant, s: Uint8Array, o = {}) => {
  const r = await encode(v, s, o);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const dec = async (v: Variant, s: string) => {
  const r = await decode(v, s);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('Base16 e Base32 (RFC 4648)', () => {
  it('vettori Base16', async () => {
    expect(await enc('base16', t('f'))).toBe('66');
    expect(await enc('base16', t('foobar'))).toBe('666F6F626172');
    expect(bytesToUtf8(await dec('base16', '66 6f 6F'))).toBe('foo');
  });

  it('vettori Base32 con riempimento', async () => {
    const exp = ['', 'MY======', 'MZXQ====', 'MZXW6===', 'MZXW6YQ=', 'MZXW6YTB', 'MZXW6YTBOI======'];
    const inputs = ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'];
    for (let i = 0; i < inputs.length; i++) {
      expect(await enc('base32', t(inputs[i]), { pad: true })).toBe(exp[i]);
      expect(bytesToUtf8(await dec('base32', exp[i]))).toBe(inputs[i]);
    }
  });

  it('Base32 senza riempimento e decodifica minuscola', async () => {
    expect(await enc('base32', t('foobar'))).toBe('MZXW6YTBOI');
    expect(bytesToUtf8(await dec('base32', 'mzxw6ytboi'))).toBe('foobar');
  });

  it('vettori Base32 hex-extended', async () => {
    const exp = ['', 'CO======', 'CPNG====', 'CPNMU===', 'CPNMUOG=', 'CPNMUOJ1', 'CPNMUOJ1E8======'];
    const inputs = ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'];
    for (let i = 0; i < inputs.length; i++) {
      expect(await enc('base32hex', t(inputs[i]), { pad: true })).toBe(exp[i]);
      expect(bytesToUtf8(await dec('base32hex', exp[i]))).toBe(inputs[i]);
    }
  });

  it('Crockford: alfabeto, alias e trattini', async () => {
    expect(await enc('crockford', t('foobar'))).toBe('CSQPYRK1E8');
    expect(bytesToUtf8(await dec('crockford', 'csqp-yrk1-e8'))).toBe('foobar');
    // O -> 0, I e L -> 1
    expect(await dec('crockford', 'OI')).toEqual(await dec('crockford', '01'));
    expect(await dec('crockford', 'LO')).toEqual(await dec('crockford', '10'));
  });

  it('errori con posizione e lunghezza', async () => {
    expect(await decode('base32', 'MZXW1')).toEqual({ ok: false, error: 'invalid-char', pos: 5, char: '1' });
    expect(await decode('base32', 'MZX')).toMatchObject({ ok: false, error: 'length' });
    expect(await decode('base32', 'MY=====')).toMatchObject({ ok: false, error: 'padding' });
    expect(await decode('base32', 'MY==A===')).toMatchObject({ ok: false, error: 'padding', pos: 5 });
    expect(await decode('base16', '6g')).toEqual({ ok: false, error: 'invalid-char', pos: 2, char: 'g' });
    expect(await decode('base16', '666')).toMatchObject({ ok: false, error: 'length' });
  });
});

describe('Base58 e Base58Check', () => {
  it('vettori noti', async () => {
    expect(await enc('base58', t('Hello World!'))).toBe('2NEpo7TZRRrLZSi2U');
    expect(await enc('base58', t('The quick brown fox jumps over the lazy dog.'))).toBe(
      'USm3fpXnKG5EUBx2ndxBDMPVciP5hGey2Jh4NDv6gmeo1LkMeiKrLJUUBk6Z',
    );
    expect(await enc('base58', Uint8Array.from([0, 0, 0x28, 0x7f, 0xb4, 0xcd]))).toBe('11233QC4');
    expect(await dec('base58', '11233QC4')).toEqual(Uint8Array.from([0, 0, 0x28, 0x7f, 0xb4, 0xcd]));
    expect(await enc('base58', new Uint8Array(0))).toBe('');
    expect(await enc('base58', Uint8Array.from([0]))).toBe('1');
  });

  it('carattere non valido con posizione (0, O, I, l)', async () => {
    expect(await decode('base58', '12O4')).toEqual({ ok: false, error: 'invalid-char', pos: 3, char: 'O' });
    expect(await decode('base58', 'ab\nl')).toMatchObject({ error: 'invalid-char', pos: 4, char: 'l' });
  });

  it('Base58Check: indirizzo Bitcoin noto', async () => {
    const payload = Uint8Array.from('00f54a5851e9372b87810a8e60cdd2e7cfd80b6e31'.match(/../g)!.map((h) => parseInt(h, 16)));
    expect(await enc('base58check', payload)).toBe('1PMycacnJaSqwwJqjawXBErnLsZ7RkXUAs');
    expect(await dec('base58check', '1PMycacnJaSqwwJqjawXBErnLsZ7RkXUAs')).toEqual(payload);
  });

  it('Base58Check: checksum sbagliato e testo troppo corto', async () => {
    expect(await decode('base58check', '1PMycacnJaSqwwJqjawXBErnLsZ7RkXUAt')).toMatchObject({ ok: false, error: 'checksum' });
    expect(await decode('base58check', '12')).toMatchObject({ ok: false, error: 'length' });
  });

  it('input troppo grande per Base58', async () => {
    expect(await encode('base58', new Uint8Array(30_000))).toMatchObject({ ok: false, error: 'too-big' });
  });
});

describe('Ascii85 e Z85', () => {
  it('vettori Ascii85', async () => {
    expect(await enc('ascii85', t('Man '))).toBe('9jqo^');
    expect(await enc('ascii85', t('foobar'))).toBe('AoDTs@<)');
    expect(await enc('ascii85', Uint8Array.from([0, 0, 0, 0, 0x61, 0x62]))).toBe('z@:B');
    expect(await enc('ascii85', t('Man '), { wrap: true })).toBe('<~9jqo^~>');
    expect(bytesToUtf8(await dec('ascii85', '<~AoDTs@<)~>'))).toBe('foobar');
    expect(await dec('ascii85', 'z@:B')).toEqual(Uint8Array.from([0, 0, 0, 0, 0x61, 0x62]));
    expect(await dec('ascii85', '')).toEqual(new Uint8Array(0));
  });

  it('errori Ascii85', async () => {
    expect(await decode('ascii85', '9jq{o')).toMatchObject({ ok: false, error: 'invalid-char', pos: 4, char: '{' });
    expect(await decode('ascii85', '9jz')).toMatchObject({ ok: false, error: 'z-position', pos: 3 });
    expect(await decode('ascii85', 'uuuuu')).toMatchObject({ ok: false, error: 'overflow' });
    expect(await decode('ascii85', '9jqo^A')).toMatchObject({ ok: false, error: 'length' });
  });

  it('vettore Z85 (ZeroMQ) e lunghezza multipla di 4', async () => {
    const bytes = Uint8Array.from([0x86, 0x4f, 0xd2, 0x6f, 0xb5, 0x59, 0xf7, 0x5b]);
    expect(await enc('z85', bytes)).toBe('HelloWorld');
    expect(await dec('z85', 'HelloWorld')).toEqual(bytes);
    expect(await encode('z85', t('abc'))).toMatchObject({ ok: false, error: 'z85-length' });
    expect(await decode('z85', 'Hello')).toMatchObject({ ok: true });
    expect(await decode('z85', 'Hell')).toMatchObject({ ok: false, error: 'z85-length' });
    expect(await decode('z85', 'Hel;o')).toMatchObject({ ok: false, error: 'invalid-char', pos: 4, char: ';' });
  });
});

describe('Ritorno a capo, ingresso hex, limiti', () => {
  it('a capo ogni N caratteri e decodifica che li ignora', async () => {
    const out = await enc('base32', t('foobarfoobar'), { lineWidth: 8 });
    expect(out).toBe('MZXW6YTB\nOJTG633C\nMFZA');
    expect(bytesToUtf8(await dec('base32', out))).toBe('foobarfoobar');
    expect(wrapLines('abc', 0)).toBe('abc');
  });

  it('parseHexInput accetta separatori e 0x', () => {
    expect(parseHexInput('0xDE 0xad:be,EF')).toEqual({ ok: true, value: Uint8Array.from([0xde, 0xad, 0xbe, 0xef]) });
    expect(parseHexInput('')).toEqual({ ok: true, value: new Uint8Array(0) });
    expect(parseHexInput('abc')).toMatchObject({ ok: false, error: 'hex-odd' });
    expect(parseHexInput('ab zz')).toEqual({ ok: false, error: 'hex-char', pos: 4, char: 'z' });
  });

  it('bytesToUtf8 riconosce i byte non UTF-8', () => {
    expect(bytesToUtf8(t('è'))).toBe('è');
    expect(bytesToUtf8(Uint8Array.from([0xff, 0xfe]))).toBeNull();
  });

  it('round trip su tutti i byte', async () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    for (const v of ['base16', 'base32', 'base32hex', 'crockford', 'base58', 'base58check', 'ascii85'] as Variant[]) {
      expect(await dec(v, await enc(v, all))).toEqual(all);
    }
  });

  it('oltre 10 MB rifiuta', async () => {
    expect(await encode('base16', new Uint8Array(10 * 1024 * 1024 + 1))).toMatchObject({ ok: false, error: 'too-big' });
  });
});

describe('correzioni di revisione', () => {
  it('non accetta lettere non ASCII che diventano valide in maiuscolo', async () => {
    expect(await decode('base32', 'MZXW6YTſ')).toMatchObject({ ok: false, error: 'invalid-char', pos: 8 });
    expect(await decode('base32', 'ﬆ')).toMatchObject({ ok: false, error: 'invalid-char' });
    expect(await decode('crockford', 'ſ0')).toMatchObject({ ok: false, error: 'invalid-char', pos: 1 });
  });

  it('Base58Check accetta tutto il limite dichiarato', async () => {
    expect(await encode('base58check', new Uint8Array(BASE58_MAX_BYTES))).toMatchObject({ ok: true });
    expect(await encode('base58check', new Uint8Array(BASE58_MAX_BYTES + 1))).toMatchObject({ ok: false, error: 'too-big' });
  });

  it('conserva il BOM decodificato', () => {
    expect(bytesToUtf8(Uint8Array.from([0xef, 0xbb, 0xbf, 0x61]))).toBe('\ufeffa');
  });

  it('larghezza di riga da un link: solo quelle offerte', () => {
    expect(lineWidthOption(76)).toBe(76);
    expect(lineWidthOption(10)).toBe(0);
  });
});
