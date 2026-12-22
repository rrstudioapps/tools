// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { explainJsonError } from './json-error';
import { parseJson } from './json-tools';

const kindOf = (text: string) => {
  const r = parseJson(text);
  if (r.ok) throw new Error('è valido: ' + text);
  return explainJsonError(text, r.error.position);
};

describe('explainJsonError', () => {
  it.each([
    ['{"a": 1,}', 'trailingComma'],
    ['[1, 2,\n]', 'trailingComma'],
    ['{"a": 1 "b": 2}', 'missingComma'],
    ['{"a": "x"\n "b": 2}', 'missingComma'],
    ['["a" "b"]', 'missingComma'],
    ['{"a" 1}', 'missingColon'],
    ['{"a"}', 'missingColon'],
    ['{"a": 1', 'end'],
    ['[1, 2', 'end'],
    ['{"a": "x', 'string'],
    ['{"a": "x\n"}', 'string'],
    ["{'a': 1}", 'singleQuote'],
    ['{“a”: 1}', 'smartQuote'],
    ['{"a": 1} // fine', 'comment'],
    ['{\n// nota\n"a": 1}', 'comment'],
    ['{"a": 1} {"b": 2}', 'extra'],
    ['{"a": "C:\\utenti"}', 'escape'],
    ['{"a": "\\x41"}', 'escape'],
    ['{,}', 'missingKey'],
  ])('%s → %s', (text, kind) => expect(kindOf(text).kind).toBe(kind));

  it.each([
    ['{"a": tru }', 'word', 'tru'],
    ['{"a": True}', 'word', 'True'],
    ['{"a": None}', 'word', 'None'],
    ['{"a": undefined}', 'word', 'undefined'],
    ['{"a": ciao}', 'text', 'ciao'],
    ['{nome: 1}', 'key', 'nome'],
    ['{"a": 1, true: 2}', 'key', 'true'],
    ['[012]', 'number', '012'],
    ['[+1]', 'number', '+1'],
    ['{"a": ]}', 'char', ']'],
    ['{"a": tru', 'word', 'tru'],
  ])('%s → %s «%s»', (text, kind, what) => expect(kindOf(text)).toEqual({ kind, what }));

  it('dà lo stesso risultato se il motore indica l\'inizio della parola o il segno dopo', () => {
    const text = '{"a": tru }';
    for (const p of [6, 7, 9]) expect(explainJsonError(text, p)).toEqual({ kind: 'word', what: 'tru' });
  });
  it('senza posizione resta generico', () => {
    expect(explainJsonError('x', null).kind).toBe('unknown');
  });
});
