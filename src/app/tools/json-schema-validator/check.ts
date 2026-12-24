// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Dai due testi all'esito: usato dal worker e, senza `pattern`, dal ripiego sul thread principale.
import { parseJson } from '../json-formatter/json-tools';
import { explainJsonError, type JsonProblem } from '../json-formatter/json-error';
import { validate, type Options, type ValidationResult } from './json-schema-validator';

/** Caratteri massimi di ciascun testo: oltre, la pagina si bloccherebbe già a mostrarlo. */
export const MAX_INPUT = 2_000_000;

export type Source = 'schema' | 'data';
export type CheckResult =
  | { kind: 'done'; result: ValidationResult }
  | { kind: 'empty' | 'tooLarge'; source: Source }
  | { kind: 'syntax'; source: Source; line: number | null; column: number | null; problem: JsonProblem }
  | { kind: 'tooDeep' };

export function checkTexts(schemaText: string, dataText: string, options: Partial<Options>): CheckResult {
  const values: unknown[] = [];
  for (const [source, text] of [['schema', schemaText], ['data', dataText]] as const) {
    if (!text.trim()) return { kind: 'empty', source };
    if (text.length > MAX_INPUT) return { kind: 'tooLarge', source };
    const parsed = parseJson(text);
    if (!parsed.ok) {
      const { line, column, position } = parsed.error;
      return { kind: 'syntax', source, line, column, problem: explainJsonError(text, position) };
    }
    values.push(parsed.value);
  }
  try {
    return { kind: 'done', result: validate(values[0], values[1], options) };
  } catch (e) {
    // annidamento che esaurisce lo stack (confronto di valori per enum, const, uniqueItems)
    if (e instanceof RangeError) return { kind: 'tooDeep' };
    throw e;
  }
}
