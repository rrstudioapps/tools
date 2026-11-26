// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura del confronto tra file .env / .properties / .ini. */

/** Dimensione massima di ciascun file letto (caratteri oltre questa soglia vengono ignorati). */
export const MAX_ENV_CHARS = 2 * 1024 * 1024;
/** Segnaposto mostrato al posto dei valori mascherati (di lunghezza fissa, per non rivelare quella vera). */
export const MASK = '••••••••';

export interface EnvEntry {
  key: string;
  value: string;
  /** Riga (da 1) dell'ultima definizione. */
  line: number;
}

export interface EnvIssue {
  line: number;
  text: string;
  reason: 'syntax' | 'unterminated';
}

export interface Duplicate {
  key: string;
  lines: number[];
}

export interface ParsedEnv {
  entries: Map<string, EnvEntry>;
  duplicates: Duplicate[];
  issues: EnvIssue[];
}

const SEPARATED = /^([^=:\s][^=:]*?)\s*[=:]\s*(.*)$/s;

function findClose(s: string, quote: string): number {
  for (let k = 0; k < s.length; k++) {
    if (quote === '"' && s[k] === '\\') {
      k++;
      continue;
    }
    if (s[k] === quote) return k;
  }
  return -1;
}

function unescapeDouble(s: string): string {
  return s.replace(/\\([nrt"\\])/g, (_, c: string) => (c === 'n' ? '\n' : c === 'r' ? '\r' : c === 't' ? '\t' : c));
}

/**
 * Legge un file .env / .properties / .ini: commenti (#, ; e !), righe vuote, «export», sezioni [nome]
 * (la chiave diventa nome.chiave), valori tra virgolette anche su più righe, commenti a fine riga dopo uno spazio.
 * Se una chiave compare più volte vale l'ultima e il fatto viene segnalato.
 */
export function parseEnv(input: string): ParsedEnv {
  const text = (input.startsWith('\ufeff') ? input.slice(1) : input).slice(0, MAX_ENV_CHARS);
  const lines = text.split(/\r\n|\n|\r/);
  const entries = new Map<string, EnvEntry>();
  const dupLines = new Map<string, number[]>();
  const issues: EnvIssue[] = [];
  let section = '';

  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t === '' || /^[#;!]/.test(t)) continue;
    const sec = /^\[([^\]]*)\]$/.exec(t);
    if (sec) {
      section = sec[1].trim();
      continue;
    }
    const m = SEPARATED.exec(t.replace(/^export\s+/, ''));
    if (!m) {
      issues.push({ line: i + 1, text: t.slice(0, 200), reason: 'syntax' });
      continue;
    }
    const key = (section ? section + '.' : '') + m[1].trim();
    const rest = m[2];
    let value: string;
    const q = rest[0];
    const startLine = i;

    if (q === '"' || q === "'" || q === '`') {
      let buf = rest.slice(1);
      let j = i;
      let close = findClose(buf, q);
      while (close < 0 && j + 1 < lines.length) {
        j++;
        buf += '\n' + lines[j];
        close = findClose(buf, q);
      }
      if (close >= 0) {
        const inner = buf.slice(0, close);
        value = q === '"' ? unescapeDouble(inner) : inner;
        i = j;
      } else {
        // virgolette mai chiuse: si prende il resto della riga così com'è e si segnala
        issues.push({ line: startLine + 1, text: t.slice(0, 200), reason: 'unterminated' });
        value = rest;
      }
    } else {
      value = rest.replace(/\s+#.*$/, '').trim();
    }

    const prev = entries.get(key);
    if (prev) {
      const l = dupLines.get(key) ?? [prev.line];
      l.push(startLine + 1);
      dupLines.set(key, l);
    }
    entries.set(key, { key, value, line: startLine + 1 });
  }

  return { entries, duplicates: [...dupLines].map(([key, l]) => ({ key, lines: l })), issues };
}

// --- confronto ---

export type DiffStatus = 'added' | 'removed' | 'changed' | 'same';

export interface DiffRow {
  key: string;
  status: DiffStatus;
  /** Valore nel primo file (assente se la chiave è stata aggiunta). */
  a?: string;
  /** Valore nel secondo file (assente se la chiave è stata rimossa). */
  b?: string;
}

export interface DiffResult {
  rows: DiffRow[];
  counts: Record<DiffStatus, number>;
}

export interface CompareOptions {
  /** Ignora spazi iniziali/finali e righe di spazi ripetuti dentro i valori. */
  ignoreWhitespace: boolean;
}

export function normalizeValue(v: string, ignoreWhitespace: boolean): string {
  return ignoreWhitespace ? v.trim().replace(/\s+/g, ' ') : v;
}

/** «Aggiunte» = presenti solo nel secondo file, «rimosse» = solo nel primo. Righe in ordine alfabetico di chiave. */
export function compareEnv(a: Map<string, EnvEntry>, b: Map<string, EnvEntry>, opts: CompareOptions): DiffResult {
  const keys = [...new Set([...a.keys(), ...b.keys()])].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  const counts: Record<DiffStatus, number> = { added: 0, removed: 0, changed: 0, same: 0 };
  const rows: DiffRow[] = keys.map((key) => {
    const ea = a.get(key);
    const eb = b.get(key);
    let row: DiffRow;
    if (ea && !eb) row = { key, status: 'removed', a: ea.value };
    else if (!ea && eb) row = { key, status: 'added', b: eb.value };
    else {
      const va = ea!.value;
      const vb = eb!.value;
      const same = normalizeValue(va, opts.ignoreWhitespace) === normalizeValue(vb, opts.ignoreWhitespace);
      row = { key, status: same ? 'same' : 'changed', a: va, b: vb };
    }
    counts[row.status]++;
    return row;
  });
  return { rows, counts };
}

/** Valore da mostrare: mascherato (vuoto resta vuoto) oppure con gli a capo resi visibili come \n. */
export function displayValue(v: string, mask: boolean): string {
  if (v === '') return '';
  return mask ? MASK : v.replace(/\r/g, '\\r').replace(/\n/g, '\\n');
}

export interface ReportLabels {
  added: string;
  removed: string;
  changed: string;
  same: string;
}

/** Report in testo semplice; con `mask` non contiene alcun valore. */
export function buildReport(res: DiffResult, opts: { mask: boolean; labels: ReportLabels }): string {
  const { mask, labels } = opts;
  const dv = (v: string | undefined): string => displayValue(v ?? '', mask);
  const out: string[] = [];
  const section = (status: DiffStatus, title: string, line: (r: DiffRow) => string): void => {
    const rows = res.rows.filter((r) => r.status === status);
    if (rows.length === 0) return;
    if (out.length) out.push('');
    out.push(`${title} (${rows.length})`, ...rows.map(line));
  };
  section('added', labels.added, (r) => `+ ${r.key}=${dv(r.b)}`);
  section('removed', labels.removed, (r) => `- ${r.key}=${dv(r.a)}`);
  section('changed', labels.changed, (r) => `~ ${r.key}: ${dv(r.a)} -> ${dv(r.b)}`);
  const same = res.rows.filter((r) => r.status === 'same').map((r) => r.key);
  if (same.length) {
    if (out.length) out.push('');
    out.push(`${labels.same} (${same.length}): ${same.join(', ')}`);
  }
  return out.join('\n');
}
