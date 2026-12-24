// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { Asn1Error, MAX_DEPTH, decodeOid, describe as value, dump, flatten, parse, readFile, readText, tagName, toHex } from './asn1-viewer';

const bytes = (hex: string) => Uint8Array.from(hex.replaceAll(' ', '').match(/../g) ?? [], (h) => parseInt(h, 16));
const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return e instanceof Asn1Error ? e.code : String(e);
  }
  return 'nessun errore';
};
const first = (hex: string) => {
  const data = bytes(hex);
  const node = parse(data)[0];
  return { data, node, text: value(data, node).text };
};

describe('vettori di X.690', () => {
  it('OID {2 100 3} (8.19.5) e RSADSI', () => {
    expect(first('06 03 81 34 03').text).toBe('2.100.3');
    expect(first('06 06 2a 86 48 86 f7 0d').text).toBe('1.2.840.113549');
  });
  it('BIT STRING 0A3B5F291CD (8.6.4.2), primitiva e costruita indefinita', () => {
    expect(first('03 07 04 0a 3b 5f 29 1c d0').text).toBe('(4 unused) 0a 3b 5f 29 1c d0');
    const { node } = first('23 80 03 03 00 0a 3b 03 05 04 5f 29 1c d0 00 00');
    expect(node).toMatchObject({ constructed: true, indefinite: true, headerLength: 2, length: 12 });
    expect(node.children.map((c) => c.offset)).toEqual([2, 7]);
  });
  it('lunghezze 38 e 201 (8.1.3)', () => {
    expect(first('04 26' + '00'.repeat(38)).node.length).toBe(38);
    const long = first('04 81 c9' + '00'.repeat(201)).node;
    expect(long).toMatchObject({ headerLength: 3, length: 201, notes: [] });
  });
  it('SEQUENCE di IA5String e BOOLEAN (8.9.3)', () => {
    const data = bytes('30 0a 16 05 53 6d 69 74 68 01 01 ff');
    const [seq] = parse(data);
    expect(seq.children.map((c) => [tagName(c), value(data, c).text])).toEqual([['IA5String', 'Smith'], ['BOOLEAN', 'TRUE']]);
  });
});

describe('valori', () => {
  it('interi con segno, grandi e non minimi', () => {
    expect(first('02 01 ff').text).toBe('-1');
    expect(first('02 02 00 80').text).toBe('128');
    expect(first('02 11 01' + '00'.repeat(16)).text).toContain('01 00 00');
    const { data, node } = first('02 02 00 01');
    expect(value(data, node).invalid).toBe(true);
  });
  it('tempi, stringhe e controlli', () => {
    const utc = (s: string, tag = '17') => first(tag + s.length.toString(16).padStart(2, '0') + toHex(new TextEncoder().encode(s))).text;
    expect(utc('491231235959Z')).toBe('2049-12-31 23:59:59 UTC');
    expect(utc('500101000000Z')).toBe('1950-01-01 00:00:00 UTC');
    expect(utc('20500101120000Z', '18')).toBe('2050-01-01 12:00:00 UTC');
    expect(first('1e 04 00 41 00 e8').text).toBe('Aè');
    expect(first('0c 02 41 0a').text).toBe('A\\u000a');
    const bad = first('17 03 61 62 63');
    expect(value(bad.data, bad.node).invalid).toBe(true);
    expect(decodeOid(bytes('80 01'))).toBeNull();
    expect(decodeOid(bytes('2a 86'))).toBeNull();
    expect(first('06 03 55 04 03').text).toBe('2.5.4.3 (commonName)');
  });
  it('classi non universali e tag alti', () => {
    const { node } = first('bf 81 00 03 02 01 05');
    expect(tagName(node)).toBe('[128]');
    expect(node.headerLength).toBe(4);
    expect(tagName(first('41 00').node)).toBe('[APPLICATION 1]');
    expect(first('80 02 68 69').text).toBe('hi');
  });
});

describe('contenuto incapsulato', () => {
  it('apre OCTET STRING e BIT STRING che contengono DER', () => {
    const data = bytes('30 0e 04 04 03 02 05 a0 03 06 00 30 03 02 01 07');
    const [seq] = parse(data);
    expect(seq.children.map((c) => c.encapsulated)).toEqual([true, true]);
    expect(seq.children[1].children[0].offset).toBe(11);
    expect(flatten([seq]).map((r) => r.depth)).toEqual([0, 1, 2, 1, 2, 3]);
    expect(flatten([seq], new Set([0]))).toHaveLength(1);
    expect(parse(data, false)[0].children[0].children).toEqual([]);
  });
  it('lascia chiuso ciò che non è un DER esatto', () => {
    expect(first('04 05 30 80 00 00 00').node.encapsulated).toBe(false);
    expect(first('04 04 30 02 05 00').node).toMatchObject({ encapsulated: true });
    expect(first('04 03 30 05 00').node.encapsulated).toBe(false);
    // un punto EC (04 …) in un BIT STRING non va letto come OCTET STRING
    expect(first('03 05 00 04 02 aa bb').node.encapsulated).toBe(false);
  });
});

describe('errori e limiti', () => {
  it('riconosce i dati rotti', () => {
    expect(code(() => parse(bytes('30')))).toBe('truncated');
    expect(code(() => parse(bytes('30 05 02 01')))).toBe('truncated');
    expect(code(() => parse(bytes('04 84 ff ff ff ff')))).toBe('truncated');
    expect(code(() => parse(bytes('04 80 00 00')))).toBe('indefinite');
    expect(code(() => parse(bytes('00 00')))).toBe('eoc');
    expect(code(() => parse(bytes('04 ff 00')))).toBe('length');
    expect(code(() => parse(bytes('30 80 02 01 00')))).toBe('truncated');
    expect(code(() => parse(bytes('1f ff ff ff ff ff 7f 00')))).toBe('tag');
    expect(code(() => parse(bytes('30 80'.repeat(MAX_DEPTH + 2) + '00 00'.repeat(MAX_DEPTH + 2))))).toBe('depth');
  });
  it('segnala le forme non DER', () => {
    expect(first('04 81 01 aa').node.notes).toEqual(['length']);
    expect(first('1f 04 00').node.notes).toEqual(['tag-form']);
  });
});

describe('ingresso', () => {
  it('riconosce PEM con più blocchi, hex, base64 e DER', () => {
    const pem = '-----BEGIN A-----\nAgEF\n-----END A-----\ntesto\n-----BEGIN B KEY-----\nBQA=\n-----END B KEY-----';
    expect(readText(pem).blocks.map((b) => [b.label, toHex(b.bytes)])).toEqual([['A', '02 01 05'], ['B KEY', '05 00']]);
    expect(readText('30:03:02:01:05').kind).toBe('hex');
    expect(readText('MAMCAQU=').kind).toBe('base64');
    expect(readFile(bytes('05 00')).kind).toBe('der');
    expect(readFile(new TextEncoder().encode(pem)).kind).toBe('pem');
  });
  it('rifiuta testo estraneo e PEM cifrati', () => {
    expect(code(() => readText('ciao!'))).toBe('format');
    expect(code(() => readText('-----BEGIN A-----\nAgEF'))).toBe('format');
    expect(code(() => readText('-----BEGIN K-----\nProc-Type: 4,ENCRYPTED\n\nAAAA\n-----END K-----'))).toBe('encrypted');
    expect(code(() => readText(' '))).toBe('empty');
  });
  it('produce il testo dell’albero', () => {
    const data = bytes('30 03 02 01 05');
    expect(dump(data, parse(data))).toBe('     0:d=0  hl=2 l=   3 cons: SEQUENCE\n     2:d=1  hl=2 l=   1 prim:   INTEGER : 5');
  });
});
