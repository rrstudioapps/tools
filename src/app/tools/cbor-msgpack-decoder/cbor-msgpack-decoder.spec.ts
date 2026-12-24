// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { CodecError, MAX_DEPTH, bytesToHex, decode, diagnostic, encodeJson, floatText, hexToBytes, parseInput, parseJson, toJson, type Format } from './cbor-msgpack-decoder';

const bytes = (hex: string) => hexToBytes(hex) as Uint8Array;
const diag = (hex: string, format: Format = 'cbor') => decode(bytes(hex), format).map(diagnostic).join(', ');
const json = (hex: string, format: Format = 'cbor') => toJson(decode(bytes(hex), format));
const enc = (text: string, format: Format = 'cbor') => bytesToHex(encodeJson(text, format));
const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return e instanceof CodecError ? e.code : String(e);
  }
  return 'nessun errore';
};

describe('CBOR: appendice A di RFC 8949', () => {
  // [hex, notazione diagnostica]
  const vectors: [string, string][] = [
    ['00', '0'], ['01', '1'], ['0a', '10'], ['17', '23'], ['1818', '24'], ['1819', '25'], ['1864', '100'], ['1903e8', '1000'],
    ['1a000f4240', '1000000'], ['1b000000e8d4a51000', '1000000000000'], ['1bffffffffffffffff', '18446744073709551615'],
    ['c249010000000000000000', '18446744073709551616'], ['3bffffffffffffffff', '-18446744073709551616'],
    ['c349010000000000000000', '-18446744073709551617'], ['20', '-1'], ['29', '-10'], ['3863', '-100'], ['3903e7', '-1000'],
    ['f90000', '0.0'], ['f98000', '-0.0'], ['f93c00', '1.0'], ['fb3ff199999999999a', '1.1'], ['f93e00', '1.5'], ['f97bff', '65504.0'],
    ['fa47c35000', '100000.0'], ['fa7f7fffff', '3.4028234663852886e+38'], ['fb7e37e43c8800759c', '1.0e+300'],
    ['f90001', '5.960464477539063e-8'], ['f90400', '0.00006103515625'], ['f9c400', '-4.0'], ['fbc010666666666666', '-4.1'],
    ['f97c00', 'Infinity'], ['f97e00', 'NaN'], ['f9fc00', '-Infinity'], ['fa7f800000', 'Infinity'], ['fa7fc00000', 'NaN'],
    ['faff800000', '-Infinity'], ['fb7ff0000000000000', 'Infinity'], ['fb7ff8000000000000', 'NaN'], ['fbfff0000000000000', '-Infinity'],
    ['f4', 'false'], ['f5', 'true'], ['f6', 'null'], ['f7', 'undefined'], ['f0', 'simple(16)'], ['f8ff', 'simple(255)'],
    ['c074323031332d30332d32315432303a30343a30305a', '0("2013-03-21T20:04:00Z")'], ['c11a514b67b0', '1(1363896240)'],
    ['c1fb41d452d9ec200000', '1(1363896240.5)'], ['d74401020304', "23(h'01020304')"], ['d818456449455446', "24(h'6449455446')"],
    ['d82076687474703a2f2f7777772e6578616d706c652e636f6d', '32("http://www.example.com")'],
    ['40', "h''"], ['4401020304', "h'01020304'"], ['60', '""'], ['6161', '"a"'], ['6449455446', '"IETF"'], ['62225c', '"\\"\\\\"'],
    ['62c3bc', '"ü"'], ['63e6b0b4', '"水"'], ['64f0908591', '"𐅑"'],
    ['80', '[]'], ['83010203', '[1, 2, 3]'], ['8301820203820405', '[1, [2, 3], [4, 5]]'],
    ['98190102030405060708090a0b0c0d0e0f101112131415161718181819', `[${Array.from({ length: 25 }, (_, i) => i + 1).join(', ')}]`],
    ['a0', '{}'], ['a201020304', '{1: 2, 3: 4}'], ['a26161016162820203', '{"a": 1, "b": [2, 3]}'], ['826161a161626163', '["a", {"b": "c"}]'],
    ['a56161614161626142616361436164614461656145', '{"a": "A", "b": "B", "c": "C", "d": "D", "e": "E"}'],
    ['5f42010243030405ff', "(_ h'0102', h'030405')"], ['7f657374726561646d696e67ff', '(_ "strea", "ming")'], ['9fff', '[_ ]'],
    ['9f018202039f0405ffff', '[_ 1, [2, 3], [_ 4, 5]]'], ['9f01820203820405ff', '[_ 1, [2, 3], [4, 5]]'],
    ['83018202039f0405ff', '[1, [2, 3], [_ 4, 5]]'], ['83019f0203ff820405', '[1, [_ 2, 3], [4, 5]]'],
    ['bf61610161629f0203ffff', '{_ "a": 1, "b": [_ 2, 3]}'], ['826161bf61626163ff', '["a", {_ "b": "c"}]'],
    ['bf6346756ef563416d7421ff', '{_ "Fun": true, "Amt": -2}'],
  ];
  it.each(vectors)('%s', (hex, expected) => {
    expect(diag(hex)).toBe(expected);
  });

  it('riconosce gli elementi non ben formati (appendice F)', () => {
    expect(code(() => diag('18'))).toBe('truncated');
    expect(code(() => diag('4401'))).toBe('truncated');
    expect(code(() => diag('9bffffffffffffffff'))).toBe('truncated');
    expect(code(() => diag('5bffffffffffffffff01'))).toBe('truncated');
    expect(code(() => diag('9f'))).toBe('truncated');
    expect(code(() => diag('c0'))).toBe('truncated');
    expect(code(() => diag('1c'))).toBe('reserved');
    expect(code(() => diag('1f'))).toBe('reserved');
    expect(code(() => diag('df'))).toBe('reserved');
    expect(code(() => diag('fc'))).toBe('reserved');
    expect(code(() => diag('f818'))).toBe('simple');
    expect(code(() => diag('ff'))).toBe('break');
    expect(code(() => diag('81ff'))).toBe('break');
    expect(code(() => diag('bf01ff'))).toBe('break');
    expect(code(() => diag('5f00ff'))).toBe('chunk');
    expect(code(() => diag('5f5f4100ffff'))).toBe('chunk');
    expect(code(() => diag('61ff'))).toBe('utf8');
  });

  it('limita annidamento e accetta le sequenze', () => {
    expect(code(() => diag('81'.repeat(MAX_DEPTH + 1) + '00'))).toBe('depth');
    expect(diag('81'.repeat(MAX_DEPTH) + '00')).toContain('[[[');
    expect(diag('0102')).toBe('1, 2');
    expect(json('0102').text).toBe('[\n  1,\n  2\n]');
  });
});

describe('conversione in JSON', () => {
  it('tiene esatti gli interi grandi e segnala', () => {
    expect(json('1bffffffffffffffff')).toEqual({ text: '18446744073709551615', warnings: ['bigint'] });
    expect(json('c249010000000000000000').text).toBe('18446744073709551616');
  });
  it('rende i byte in base64url, o come chiede il tag', () => {
    expect(json('42fbff')).toEqual({ text: '"-_8"', warnings: ['bytes'] });
    expect(json('d642fbff').text).toBe('"+/8="');
    expect(json('d742fbff').text).toBe('"fbff"');
  });
  it('gestisce chiavi non testuali, doppioni e valori senza corrispondente', () => {
    const r = json('a301f702f97e000103');
    expect(r.text).toBe('{\n  "1": 3,\n  "2": null\n}');
    expect(r.warnings.sort()).toEqual(['dup', 'key', 'nonfinite', 'undefined']);
  });
});

describe('da JSON a CBOR', () => {
  it('usa la forma preferita della specifica', () => {
    expect(enc('[1,[2,3],[4,5]]')).toBe('8301820203820405');
    expect(enc('{"a":1,"b":[2,3]}')).toBe('a26161016162820203');
    expect(enc('1000000000000')).toBe('1b000000e8d4a51000');
    expect(enc('-1000')).toBe('3903e7');
    expect(enc('18446744073709551616')).toBe('c249010000000000000000');
    expect(enc('-18446744073709551617')).toBe('c349010000000000000000');
    expect(enc('1.0')).toBe('f93c00');
    expect(enc('-0.0')).toBe('f98000');
    expect(enc('65504.0')).toBe('f97bff');
    expect(enc('100000.0')).toBe('fa47c35000');
    expect(enc('1.1')).toBe('fb3ff199999999999a');
    expect(enc('5.960464477539063e-8')).toBe('f90001');
    expect(enc('0.00006103515625')).toBe('f90400');
    expect(enc('"ü"')).toBe('62c3bc');
    expect(enc('[true,false,null]')).toBe('83f5f4f6');
  });
  it('rifiuta JSON sbagliato, chiavi ripetute e surrogati isolati', () => {
    for (const bad of ['{', '[1,]', '01', '{"a" 1}', '1 2', 'NaN', '"a', "{'a':1}"]) expect(code(() => parseJson(bad))).toBe('json');
    expect(code(() => parseJson('{"a":1,"a":2}'))).toBe('json-dup');
    expect(code(() => parseJson('"\\ud800"'))).toBe('surrogate');
    expect(code(() => parseJson('1e400'))).toBe('range');
    expect(code(() => parseJson('  '))).toBe('empty');
    expect(code(() => parseJson('['.repeat(MAX_DEPTH + 2)))).toBe('depth');
  });
});

describe('MessagePack', () => {
  // esempio della pagina msgpack.org: 18 byte
  const home = '82a7636f6d70616374c3a6736368656d6100';
  it('decodifica e ricodifica l’esempio ufficiale', () => {
    expect(diag(home, 'msgpack')).toBe('{"compact": true, "schema": 0}');
    expect(enc('{"compact":true,"schema":0}', 'msgpack')).toBe(home);
  });
  it('legge i formati interi ai limiti', () => {
    expect(diag('ccffcdffffceffffffffcfffffffffffffffff', 'msgpack')).toBe('255, 65535, 4294967295, 18446744073709551615');
    expect(diag('e0ffd080d18000d280000000d38000000000000000', 'msgpack')).toBe('-32, -1, -128, -32768, -2147483648, -9223372036854775808');
  });
  it('scrive la forma più corta e torna indietro', () => {
    expect(enc('[127,128,256,65536,4294967296,-32,-33,-129,-32769,-2147483649]', 'msgpack')).toBe(
      '9a7fcc80cd0100ce00010000cf0000000100000000e0d0dfd1ff7fd2ffff7fffd3ffffffff7fffffff',
    );
    const long = JSON.stringify({ s: 'x'.repeat(40), a: Array.from({ length: 20 }, () => 1.5), m: 0.1 });
    expect(toJson(decode(encodeJson(long, 'msgpack'), 'msgpack')).text.replace(/\s/g, '')).toBe(long);
    expect(code(() => enc('18446744073709551616', 'msgpack'))).toBe('range');
  });
  it('legge timestamp ed estensioni', () => {
    expect(json('d6ff00000000', 'msgpack').text).toBe('"1970-01-01T00:00:00Z"');
    // 8 byte: 30 bit di nanosecondi (500 000 000) e 34 bit di secondi (1)
    expect(json('d7ff7735940000000001', 'msgpack').text).toBe('"1970-01-01T00:00:01.5Z"');
    expect(json('c70cff00000000ffffffffffffffff', 'msgpack').text).toBe('"1969-12-31T23:59:59Z"');
    expect(diag('d40501', 'msgpack')).toBe("ext(5, h'01')");
    expect(json('c403010203', 'msgpack').text).toBe('"AQID"');
  });
  it('segnala byte mai usati e dati tronchi', () => {
    expect(code(() => diag('c1', 'msgpack'))).toBe('unused');
    expect(code(() => diag('ddffffffff', 'msgpack'))).toBe('truncated');
    expect(code(() => diag('a5616263', 'msgpack'))).toBe('truncated');
  });
});

describe('input', () => {
  it('riconosce hex e base64', () => {
    expect(parseInput('0x83, 0x01:02 03', 'auto')).toEqual({ bytes: bytes('83010203'), encoding: 'hex' });
    expect(parseInput('gwECAw==', 'auto')).toEqual({ bytes: bytes('83010203'), encoding: 'base64' });
    expect(code(() => parseInput('abc', 'hex'))).toBe('hex');
    expect(code(() => parseInput('@@', 'auto'))).toBe('base64');
    expect(code(() => parseInput('   ', 'auto'))).toBe('empty');
  });
  it('scrive i numeri con virgola mobile', () => {
    expect(floatText(1e21)).toBe('1.0e+21');
    expect(floatText(2)).toBe('2.0');
  });
});
