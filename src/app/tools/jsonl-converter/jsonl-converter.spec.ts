// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  JsonlError, JsonlReader, MAX_DISTINCT, MAX_ERRORS, detectFormat, diagnose, fieldStats, indentJson, minifyJson, outputFileName, parseCsv,
  parseJson, parseJsonl, parseLossless, splitArray, toCsv, toJsonArray, toJsonl,
} from './jsonl-converter';

const csvOptions = { delimiter: ',' as const, flatten: true, neutralize: true };
const raws = (text: string) => parseJsonl(text).records.map((r) => r.raw);

describe('JSONL', () => {
  it('esempio di jsonlines.org: un valore per riga, righe vuote saltate, CRLF e BOM', () => {
    const text = '\uFEFF["Name", "Session", "Score"]\r\n\r\n["Gilbert", "2013", 24]\r\n{"a":1}\r\n3\n"x"\nnull';
    expect(raws(text)).toEqual(['["Name","Session","Score"]', '["Gilbert","2013",24]', '{"a":1}', '3', '"x"', 'null']);
  });
  it('a pezzi spezzati ovunque dà lo stesso risultato', () => {
    const text = '{"a":"uno due"}\n{"b":[1,2]}\nrotto\n{"c":3}';
    for (const size of [1, 3, 7]) {
      const reader = new JsonlReader();
      for (let i = 0; i < text.length; i += size) reader.push(text.slice(i, i + size));
      expect(reader.end()).toEqual(parseJsonl(text));
    }
  });
  it('errori per riga, contati tutti ma elencati fino al limite', () => {
    const p = parseJsonl('{"a":1}\n{"a":1,}\n\n{"a":2}');
    expect(p.records).toHaveLength(2);
    expect(p.errors).toMatchObject([{ line: 2, code: 'trailingComma' }]);
    const many = parseJsonl('x\n'.repeat(MAX_ERRORS + 5));
    expect(many.errors).toHaveLength(MAX_ERRORS);
    expect(many.errorCount).toBe(MAX_ERRORS + 5);
  });
  it('motivo dell’errore', () => {
    expect(diagnose('[1,2,]')).toBe('trailingComma');
    expect(diagnose("{'a':1}")).toBe('singleQuote');
    expect(diagnose('{"a":1} // x')).toBe('comment');
    expect(diagnose('{"a":1}{"a":2}')).toBe('multiple');
    expect(diagnose('{"a":[1')).toBe('unclosed');
    expect(diagnose('{"a":"b')).toBe('unclosed');
    expect(diagnose('{a:1}')).toBe('invalid');
    expect(diagnose('{"u":"http://x",}')).toBe('trailingComma');
    expect(diagnose('{"u":",]"')).toBe('unclosed');
  });
});

describe('testo senza perdite', () => {
  it('compatta, rientra e divide senza toccare stringhe e numeri', () => {
    expect(minifyJson(' { "a b" : "c \\" d" ,\n "n" : 1.50 } ')).toBe('{"a b":"c \\" d","n":1.50}');
    expect(indentJson('{"a":[1,{}],"b":"x,{y}","c":[]}')).toBe('{\n  "a": [\n    1,\n    {}\n  ],\n  "b": "x,{y}",\n  "c": []\n}');
    expect(splitArray('[1,"a,b",{"c":[2,3]},[]]')).toEqual(['1', '"a,b"', '{"c":[2,3]}', '[]']);
    expect(splitArray('[]')).toEqual([]);
  });
  it('gli interi oltre 2^53 restano identici in tutti i formati', () => {
    const line = '{"id":9007199254740993,"s":"1234567890123456789","sub":{"n":-12345678901234567890},"f":0.1234567890123456789}';
    const p = parseJsonl(line);
    expect(toJsonl(p.records)).toBe(line + '\n');
    expect(toJsonArray(p.records, false)).toBe(`[${line}]\n`);
    expect(toJsonArray(p.records, true)).toContain('"id": 9007199254740993');
    expect(toCsv(p.records, csvOptions)).toContain('9007199254740993,1234567890123456789,-12345678901234567890,');
    expect(toCsv(p.records, { ...csvOptions, flatten: false })).toContain('"{""n"":-12345678901234567890}"');
    expect(parseLossless('[9007199254740991,1e20]')).toEqual([9007199254740991, 1e20]);
  });
});

describe('array JSON', () => {
  it('array, valore singolo, vuoto', () => {
    expect(parseJson('[\n {"a": 1},\n 2\n]').records.map((r) => r.raw)).toEqual(['{"a":1}', '2']);
    expect(parseJson('{"a":1}').records).toHaveLength(1);
    expect(parseJson('  ').records).toHaveLength(0);
    expect(toJsonArray([], true)).toBe('[]\n');
    expect(toJsonl([])).toBe('');
  });
  it('documento non valido', () => {
    let error: unknown;
    try {
      parseJson('[1,\n2,]');
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(JsonlError);
    expect((error as JsonlError).detail?.code).toBe('trailingComma');
  });
});

describe('CSV', () => {
  it('tipi esatti, percorsi a punti, righe irregolari', async () => {
    const p = await parseCsv('id;cap;ok;user.name\n1;00100;true;Ann\n2;20100\n', { typed: true, nested: true });
    expect(p.records.map((r) => r.raw)).toEqual(['{"id":1,"cap":"00100","ok":true,"user":{"name":"Ann"}}', '{"id":2,"cap":20100,"ok":""}']);
    expect(p.errors).toEqual([{ line: 3, code: 'fields' }]);
    const plain = await parseCsv('a.b,a.b\n1,2\n', { typed: false, nested: false });
    expect(plain.records[0].raw).toBe('{"a.b":"1","a.b_2":"2"}');
  });
  it('non scrive nel prototipo', async () => {
    const p = await parseCsv('__proto__.polluted,a\nyes,1\n', { typed: false, nested: true });
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
    expect(p.records[0].raw).toContain('"__proto__.polluted":"yes"');
  });
  it('virgolette non chiuse', async () => {
    expect((await parseCsv('a\n"x\n', { typed: true, nested: true })).errors[0].code).toBe('quote');
  });
  it('unione delle colonne, escape, formule, array e valori semplici', () => {
    const p = parseJsonl('{"a":"x,y","b":{"c":1}}\n{"d":"=1+1","a":null,"t":[1,2]}\n5');
    expect(toCsv(p.records, csvOptions)).toBe('a,b.c,d,t.0,t.1,value\r\n"x,y",1,,,,\r\n,,\'=1+1,1,2,\r\n,,,,,5\r\n');
    expect(toCsv(p.records, { delimiter: ';', flatten: false, neutralize: false })).toBe('a;b;d;t;value\r\nx,y;"{""c"":1}";;;\r\n;;=1+1;[1,2];\r\n;;;;5\r\n');
    expect(toCsv([], csvOptions)).toBe('');
  });
});

describe('formato', () => {
  it('riconosce JSONL, JSON e CSV', () => {
    expect(detectFormat('{"a":1}\n{"a":2}')).toBe('jsonl');
    expect(detectFormat('{"a":1}')).toBe('jsonl');
    expect(detectFormat('[1]\n[2]')).toBe('jsonl');
    expect(detectFormat('[{"a":1}]')).toBe('json');
    expect(detectFormat('[\n1\n]')).toBe('json');
    expect(detectFormat('{\n  "a": 1\n}')).toBe('json');
    expect(detectFormat('{"a":1,}\n{"a":2}')).toBe('jsonl');
    expect(detectFormat('id,name\n1,x')).toBe('csv');
    expect(detectFormat('[{"a":1},', '', false)).toBe('json');
    expect(detectFormat('{"a":1}', 'x.json')).toBe('json');
    expect(detectFormat('[1]', 'x.ndjson')).toBe('jsonl');
  });
  it('nome del file', () => {
    expect(outputFileName('log.2026.ndjson', 'csv')).toBe('log.2026.csv');
    expect(outputFileName('', 'json')).toBe('data.json');
  });
});

describe('statistiche', () => {
  it('presenza, tipi, valori diversi e campi annidati', () => {
    const s = fieldStats(parseJsonl('{"a":1,"u":{"n":"x"}}\n{"a":"1","u":null}\n{"a":1}\n7').records);
    expect(s.records).toBe(4);
    expect(s.fields).toEqual([
      { path: 'a', present: 3, types: { number: 2, string: 1 }, distinct: 2, example: '1' },
      { path: 'u', present: 2, types: { object: 1, null: 1 }, distinct: 0, example: '' },
      { path: 'u.n', present: 1, types: { string: 1 }, distinct: 1, example: 'x' },
    ]);
  });
  it('limiti su valori diversi e campi', () => {
    const many = fieldStats(parseJsonl(Array.from({ length: MAX_DISTINCT + 10 }, (_, i) => `{"i":${i}}`).join('\n')).records);
    expect(many.fields[0].distinct).toBe(MAX_DISTINCT);
    const wide = fieldStats(parseJson(JSON.stringify(Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`k${i}`, i])))).records);
    expect(wide.fields).toHaveLength(200);
    expect(wide.truncated).toBe(true);
  });
});
