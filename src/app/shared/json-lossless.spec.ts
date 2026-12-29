// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { jsonRisks, reformatJson } from './json-lossless';

const RISKY = '{"id":12345678901234567890,"big":1e400,"a":1,"a":2,"x":1.0,"z":-0}';

describe('JSON senza perdite', () => {
  it('reimpagina senza cambiare numeri né perdere chiavi ripetute', () => {
    expect(reformatJson(RISKY, '')).toBe(RISKY);
    expect(reformatJson(' { "b" : [ 1.50 , {} , [] ] , "a" : "x { , }\\" " } ', '  ', true)).toBe(
      '{\n  "a": "x { , }\\" ",\n  "b": [\n    1.50,\n    {},\n    []\n  ]\n}',
    );
  });
  it('come JSON.stringify quando non c\'è niente a rischio', () => {
    const v = { a: [1, { b: null, c: true }], d: 'è' };
    expect(reformatJson(JSON.stringify(v), '  ')).toBe(JSON.stringify(v, null, 2));
  });
  it('segnala solo ciò che cambierebbe valore', () => {
    expect(jsonRisks(RISKY)).toEqual({ numbers: ['12345678901234567890', '1e400'], keys: ['a'] });
    expect(jsonRisks('[0.1, 1.0, -0, 1e2, 100, 9007199254740991, {"a":{"a":1},"b":[{"a":1},{"a":2}]}]')).toEqual({ numbers: [], keys: [] });
    expect(jsonRisks('[0.1000000000000000000001]').numbers).toHaveLength(1);
  });
});
