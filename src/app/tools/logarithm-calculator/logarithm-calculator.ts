// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Logaritmi e antilogaritmi in base qualsiasi, proprietà con passaggi, decibel e pH. */
import { formatNumber, parseDecimal } from '../../shared/decimal';

export type Mode = 'log' | 'antilog' | 'rules' | 'db' | 'ph';
export type Rule = 'product' | 'quotient' | 'power' | 'root';
export type DbKind = 'power' | 'amplitude';
export type DbDir = 'toDb' | 'fromDb';
export type PhFrom = 'h' | 'ph' | 'oh' | 'poh';
export type Field = 'base' | 'x' | 'y' | 'm' | 'n' | 'value' | 'ref' | 'db' | PhFrom;
export type LogError = 'number' | 'base' | 'positive' | 'root' | 'range';

export interface Input {
  mode: Mode;
  rule: Rule;
  kind: DbKind;
  dir: DbDir;
  from: PhFrom;
  values: Record<Field, string>;
}

export interface Row {
  key: string;
  text: string;
}

export type Outcome =
  | { ok: true; rows: Row[]; steps: string[]; nature?: 'acid' | 'neutral' | 'basic' }
  | { ok: false; field: Field; error: LogError };

type Lang = 'it' | 'en';

/** Numero per la pagina: esponenziale per i valori molto piccoli, altrimenti al massimo 10 decimali. */
export function show(n: number, lang: Lang): string {
  if (n !== 0 && Math.abs(n) < 1e-4) {
    const s = Number(n.toPrecision(10)).toExponential().replace('e+', 'e');
    return lang === 'it' ? s.replace('.', ',') : s;
  }
  return formatNumber(n, lang, 10);
}

/** Come `parseDecimal`, più le costanti «e» e «pi». */
export function parseValue(text: string, lang: Lang): number | null {
  const t = text.trim().toLowerCase();
  if (t === 'e') return Math.E;
  if (t === 'pi' || t === 'π') return Math.PI;
  return parseDecimal(t, lang);
}

/** log_base(x), con base > 0 diversa da 1 e x > 0. I risultati interi esatti restano interi. */
export function logBase(x: number, base: number): number {
  const y = base === 10 ? Math.log10(x) : base === 2 ? Math.log2(x) : Math.log(x) / Math.log(base);
  const r = Math.round(y);
  return Math.abs(y - r) < 1e-12 * Math.max(1, Math.abs(y)) ? r : y;
}

/** base^y; oltre i limiti della virgola mobile restituisce mantissa ed esponente in base 10. */
export function antilog(base: number, y: number): { value: number } | { mantissa: number; exponent: number } | null {
  const value = base ** y;
  if (Number.isFinite(value) && value > 1e-300) return { value };
  const log = y * Math.log10(base);
  if (!(Math.abs(log) <= 1e6)) return null;
  const exponent = Math.floor(log);
  return { mantissa: 10 ** (log - exponent), exponent };
}

const sub = (base: string) => (base === 'e' ? 'ln' : `log(base ${base})`);

/** Passaggi di una proprietà dei logaritmi, controllata calcolando i due membri. */
export function ruleSteps(rule: Rule, base: number, m: number, n: number, lang: Lang): { result: number; steps: string[] } {
  const f = (v: number) => show(v, lang);
  const arg = (v: number) => (v < 0 ? `(${f(v)})` : f(v));
  const name = sub(Math.abs(base - Math.E) < 1e-15 ? 'e' : f(base));
  const log = (v: string) => `${name}(${v})`;
  const lm = logBase(m, base);
  switch (rule) {
    case 'product':
    case 'quotient': {
      const times = rule === 'product';
      const ln = logBase(n, base);
      const result = times ? lm + ln : lm - ln;
      const op = times ? '·' : '÷';
      const sign = times ? '+' : '−';
      return {
        result,
        steps: [
          `${log(`${f(m)} ${op} ${f(n)}`)} = ${log(f(m))} ${sign} ${log(f(n))}`,
          `= ${f(lm)} ${sign} ${arg(ln)}`,
          `= ${f(result)}`,
        ],
      };
    }
    case 'power': {
      const result = n * lm;
      return { result, steps: [`${log(`${f(m)}^${arg(n)}`)} = ${arg(n)} · ${log(f(m))}`, `= ${arg(n)} · ${arg(lm)}`, `= ${f(result)}`] };
    }
    case 'root': {
      const result = lm / n;
      return { result, steps: [`${log(`${f(m)}^(1/${arg(n)})`)} = ${log(f(m))} ÷ ${arg(n)}`, `= ${f(lm)} ÷ ${arg(n)}`, `= ${f(result)}`] };
    }
  }
}

/** Campi richiesti dalla scheda scelta. */
export function fieldsFor(input: Pick<Input, 'mode' | 'dir' | 'from'>): Field[] {
  switch (input.mode) {
    case 'log':
      return ['base', 'x'];
    case 'antilog':
      return ['base', 'y'];
    case 'rules':
      return ['base', 'm', 'n'];
    case 'db':
      return input.dir === 'toDb' ? ['value', 'ref'] : ['db', 'ref'];
    case 'ph':
      return [input.from];
  }
}

export function solve(input: Input, lang: Lang): Outcome {
  const v = {} as Record<Field, number>;
  for (const field of fieldsFor(input)) {
    const n = field === 'base' ? parseValue(input.values[field], lang) : parseDecimal(input.values[field], lang);
    if (n === null) return { ok: false, field, error: 'number' };
    v[field] = n;
  }
  const f = (n: number) => show(n, lang);
  const fail = (field: Field, error: LogError): Outcome => ({ ok: false, field, error });

  if (fieldsFor(input).includes('base') && (v.base <= 0 || v.base === 1)) return fail('base', 'base');

  switch (input.mode) {
    case 'log': {
      if (v.x <= 0) return fail('x', 'positive');
      const y = logBase(v.x, v.base);
      return {
        ok: true,
        rows: [
          { key: 'result', text: f(y) },
          { key: 'ln', text: f(Math.log(v.x)) },
          { key: 'log10', text: f(Math.log10(v.x)) },
          { key: 'log2', text: f(Math.log2(v.x)) },
        ],
        steps: [`ln(${f(v.x)}) ÷ ln(${f(v.base)}) = ${f(Math.log(v.x))} ÷ ${f(Math.log(v.base))} = ${f(y)}`, `${f(v.base)}^${f(y)} = ${f(v.x)}`],
      };
    }
    case 'antilog': {
      const a = antilog(v.base, v.y);
      if (!a) return fail('y', 'range');
      let text: string;
      if ('value' in a) text = f(a.value);
      else {
        // l'arrotondamento può portare la mantissa a 10
        const up = Number(a.mantissa.toFixed(6)) >= 10;
        text = `${f(Number((up ? 1 : a.mantissa).toFixed(6)))}e${a.exponent + (up ? 1 : 0)}`;
      }
      return { ok: true, rows: [{ key: 'result', text }], steps: [`${f(v.base)}^${f(v.y)} = ${text}`] };
    }
    case 'rules': {
      if (v.m <= 0) return fail('m', 'positive');
      if ((input.rule === 'product' || input.rule === 'quotient') && v.n <= 0) return fail('n', 'positive');
      if (input.rule === 'root' && v.n === 0) return fail('n', 'root');
      const r = ruleSteps(input.rule, v.base, v.m, v.n, lang);
      if (!Number.isFinite(r.result)) return fail('n', 'range');
      return { ok: true, rows: [{ key: 'result', text: f(r.result) }], steps: r.steps };
    }
    case 'db': {
      const factor = input.kind === 'power' ? 10 : 20;
      if (v.ref <= 0) return fail('ref', 'positive');
      if (input.dir === 'toDb') {
        if (v.value <= 0) return fail('value', 'positive');
        const ratio = v.value / v.ref;
        const db = factor * Math.log10(ratio);
        if (!Number.isFinite(db)) return fail('value', 'range');
        return {
          ok: true,
          rows: [
            { key: 'db', text: `${f(db)} dB` },
            { key: 'ratio', text: f(ratio) },
          ],
          steps: [`${factor} · log10(${f(v.value)} ÷ ${f(v.ref)}) = ${factor} · log10(${f(ratio)}) = ${f(db)} dB`],
        };
      }
      const ratio = 10 ** (v.db / factor);
      if (!Number.isFinite(ratio * v.ref) || ratio === 0) return fail('db', 'range');
      return {
        ok: true,
        rows: [
          { key: 'ratio', text: f(ratio) },
          { key: 'value', text: f(ratio * v.ref) },
        ],
        steps: [`10^(${f(v.db)} ÷ ${factor}) = ${f(ratio)}`, `${f(ratio)} · ${f(v.ref)} = ${f(ratio * v.ref)}`],
      };
    }
    case 'ph': {
      const fromConc = input.from === 'h' || input.from === 'oh';
      const known = v[input.from];
      if (fromConc && known <= 0) return fail(input.from, 'positive');
      const p = fromConc ? -Math.log10(known) : known;
      const ph = input.from === 'h' || input.from === 'ph' ? p : 14 - p;
      // fuori da questo intervallo non è una soluzione acquosa realistica
      if (ph < -2 || ph > 16) return fail(input.from, 'range');
      const h = 10 ** -ph;
      const oh = 10 ** (ph - 14);
      const rounded = Number(ph.toFixed(6));
      return {
        ok: true,
        rows: [
          { key: 'ph', text: f(rounded) },
          { key: 'poh', text: f(Number((14 - ph).toFixed(6))) },
          { key: 'h', text: `${f(Number(h.toPrecision(6)))} mol/L` },
          { key: 'oh', text: `${f(Number(oh.toPrecision(6)))} mol/L` },
        ],
        steps: ['pH = −log10([H⁺])', 'pOH = −log10([OH⁻])', 'pH + pOH = 14 (25 °C)'],
        nature: rounded < 7 ? 'acid' : rounded > 7 ? 'basic' : 'neutral',
      };
    }
  }
}
