// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_FIXES, MAX_INPUT, repairJson } from './json-repair';

const fixed = (input: string) => {
  const r = repairJson(input, 'compact');
  if (!r.ok) throw new Error(r.error);
  return { output: r.output, codes: r.fixes.map((f) => f.code), r };
};

describe('JSON già valido', () => {
  it.each([
    '{"a":[1,2.5,-3e+2,true,false,null],"b":{},"c":[]}',
    '"testo con \\"virgolette\\" e \\u00e8"',
    '42',
    '[12345678901234567890,1.10]',
    '{"url":"http://x.it/#a","s":"a, b: {c}","q":"“tipografiche” e \'apici\'"}',
  ])('%s resta uguale', (text) => {
    const { output, codes } = fixed(text);
    expect(codes).toEqual([]);
    expect(JSON.parse(output)).toEqual(JSON.parse(text));
    if (text.includes('12345678901234567890')) expect(output).toBe(text);
  });
  it('rientra di due spazi', () => {
    expect(repairJson('{"a":[1]}')).toMatchObject({ ok: true, output: '{\n  "a": [\n    1\n  ]\n}' });
  });
});

describe('riparazioni', () => {
  it.each<[string, string, string[]]>([
    ['[1,2,]', '[1,2]', ['trailingComma']],
    ['{"a":1,}', '{"a":1}', ['trailingComma']],
    ['{"a":1 "b":2}', '{"a":1,"b":2}', ['missingComma']],
    ['["a" "b"]', '["a","b"]', ['missingComma']],
    ['[true false]', '[true,false]', ['missingComma']],
    ['{"a" 1}', '{"a":1}', ['missingColon']],
    ['{"a"=1}', '{"a":1}', ['otherColon']],
    ["{'a':'b'}", '{"a":"b"}', ['quotes', 'quotes']],
    ['{“a”: ‘b’}', '{"a":"b"}', ['quotes', 'quotes']],
    ['{a: 1, first name: 2}', '{"a":1,"first name":2}', ['unquotedKey', 'unquotedKey']],
    ['{"a": hello world}', '{"a":"hello world"}', ['unquotedValue']],
    ['{"u": http://x.it/a}', '{"u":"http://x.it/a"}', ['unquotedValue']],
    ['{"a":1 // uno\n}', '{"a":1}', ['comment']],
    ['/* c */ [1] # fine', '[1]', ['comment', 'comment']],
    ['[True, False, None, NULL]', '[true,false,null,null]', ['literal', 'literal', 'literal', 'literal']],
    ['[undefined, NaN, -Infinity]', '[null,null,null]', ['toNull', 'toNull', 'toNull']],
    ['[+1, .5, 5., 0x1F]', '[1,0.5,5,31]', ['number', 'number', 'number', 'number']],
    ['[007]', '["007"]', ['leadingZero']],
    ['{"d": 2024/01/02, "t": 12:30}', '{"d":"2024/01/02","t":"12:30"}', ['unquotedValue', 'unquotedValue']],
    ['[hello (world)]', '["hello (world)"]', ['unquotedValue']],
    ['{"a":"see "#3" now"}', '{"a":"see \\"#3\\" now"}', ['innerQuote', 'innerQuote']],
    ['{"a":"5" wide","b":1}', '{"a":"5\\" wide","b":1}', ['innerQuote']],
    ['["x" // nota\n]', '["x"]', ['comment']],
    ['{"a":[1,2', '{"a":[1,2]}', ['unclosed', 'unclosed']],
    ['{"a":[1,2}', '{"a":[1,2]}', ['unclosed']],
    ['[1,2}', '[1,2]', ['mismatched']],
    ['{"a":1}}', '{"a":1}', ['extraClosing']],
    ['[1,,2]', '[1,2]', ['extraComma']],
    ['{"a":"ciao', '{"a":"ciao"}', ['unclosedString', 'unclosed']],
    ['{"a":"uno,\n"b":2}', '{"a":"uno","b":2}', ['unclosedString']],
    ['{"a":"x\ny"}', '{"a":"x\\ny"}', ['controlChar']],
    ['{"p":"C:\\Qualcosa"}', '{"p":"C:\\\\Qualcosa"}', ['escape']],
    ['["say "hi" now"]', '["say \\"hi\\" now"]', ['innerQuote', 'innerQuote']],
    ["['it's ok']", '["it\'s ok"]', ['quotes', 'innerQuote']],
    ['["a" + "b" +\n "c"]', '["abc"]', ['concat', 'concat']],
    ['{"a":1,"b":', '{"a":1}', ['droppedKey', 'unclosed']],
    ['{"a":, "b":2}', '{"b":2}', ['droppedKey']],
    ['[1, 2, ...]', '[1,2]', ['ellipsis', 'trailingComma']],
    ['[tru', '[true]', ['truncated', 'unclosed']],
    ['{"_id": ObjectId("ab12"), "n": NumberLong(5)}', '{"_id":"ab12","n":5}', ['call', 'call']],
    ['[(1, 2)]', '[[1,2]]', ['tuple']],
    ['```json\n{"a":1}\n```', '{"a":1}', ['fence']],
    ['Ecco il risultato:\n```\n[1]\n```\nSpero aiuti.', '[1]', ['fence']],
    ['Risposta: {"a":1} fine', '{"a":1}', ['textBefore', 'textAfter']],
    ['cb({"a":1});', '{"a":1}', ['textBefore', 'textAfter']],
    ['{"a":1}\n{"a":2}', '[{"a":1},{"a":2}]', ['multiple']],
    ['"a": 1, "b": 2', '{"a":1,"b":2}', ['missingBraces']],
    ['{\\"a\\": \\"b\\"}', '{"a":"b"}', ['escaped']],
    ['\ufeff{"a":\u00a01}', '{"a":1}', ['whitespace']],
  ])('%s', (input, output, codes) => {
    const got = fixed(input);
    expect(got.output).toBe(output);
    expect(got.codes).toEqual(codes);
  });
});

describe('dubbi, righe ed errori', () => {
  it('indica la riga e separa le scelte da controllare', () => {
    const { r } = fixed('{\n  a: 1,\n  "b": NaN,\n}');
    expect(r.fixes.map((f) => [f.code, f.line, f.doubt])).toEqual([
      ['unquotedKey', 2, false],
      ['toNull', 3, true],
      ['trailingComma', 3, false],
    ]);
    expect(r.doubts).toBe(1);
  });
  it('le chiavi doppie restano entrambe e vengono segnalate', () => {
    expect(fixed('{"a":1,"a":2}')).toMatchObject({ output: '{"a":1,"a":2}', codes: ['duplicateKey'] });
  });
  it('limita l’elenco ma conta tutto', () => {
    const { r } = fixed('[' + 'True,'.repeat(MAX_FIXES + 10) + '1]');
    expect(r.fixes).toHaveLength(MAX_FIXES);
    expect(r.total).toBe(MAX_FIXES + 10);
  });
  it.each<[string, string]>([
    ['  ', 'empty'],
    ['ciao', 'nothing'],
    ['(1, 2)', 'nothing'],
    ['{"a":1 {"b":2}}', 'ambiguous'],
    ['[1: 2]', 'ambiguous'],
    ['['.repeat(600), 'tooDeep'],
    ['1'.repeat(MAX_INPUT + 1), 'tooLarge'],
  ])('rifiuta %s', (input, error) => {
    expect(repairJson(input)).toMatchObject({ ok: false, error });
  });
  it('testi lunghi e ostili in tempo lineare', () => {
    const big = 100_000;
    for (const text of ['[a' + ' '.repeat(big) + 'b]', '["x' + '\n'.repeat(big) + 'y"]', '[' + '1'.repeat(big) + 'x]']) {
      const from = Date.now();
      repairJson(text);
      expect(Date.now() - from).toBeLessThan(1000);
    }
  });
  it('qualunque troncamento o carattere in più dà un JSON valido o un errore', () => {
    const base = '{"a": [1, -2.5e3, "x\\n y", true, null], "b": {"c": "d"}} // z';
    const inputs: string[] = [];
    for (let i = 0; i < base.length; i++) {
      inputs.push(base.slice(0, i), base.slice(i));
      for (const c of ['"', "'", ',', ':', '{', '}', '[', ']', '(', ')', '\\', '/', '+', '.', '#', '`', '\n'])
        inputs.push(base.slice(0, i) + c + base.slice(i), base.slice(0, i) + c + base.slice(i + 1));
    }
    for (const input of inputs) {
      const r = repairJson(input, 'compact');
      if (r.ok) expect(() => JSON.parse(r.output), input).not.toThrow();
    }
  });
});
