// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Lettura, controllo e riscrittura dei file .po/.pot di GNU gettext.
import { parsePluralForms, pluralExamples, type PluralForms } from './plural';

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ENTRIES = 30_000;
export const MAX_PROBLEMS = 200;

export type ProblemCode =
  | 'string' | 'escape' | 'keyword' | 'orphan' | 'missingMsgid' | 'missingMsgstr' | 'order'
  | 'duplicate' | 'charset' | 'bytes' | 'bom' | 'tooMany' | 'pluralHeader' | 'pluralRange' | 'pluralMissing';

export interface Problem {
  line: number;
  code: ProblemCode;
  detail: string;
}

export interface PoEntry {
  id: number;
  line: number;
  obsolete: boolean;
  translatorComments: string[];
  extractedComments: string[];
  references: string[];
  flags: string[];
  previous: string[];
  context: string | null;
  msgid: string;
  msgidPlural: string | null;
  msgstr: string[];
  /** Righe (indici) da riscrivere quando la voce cambia. */
  msgstrFrom: number;
  msgstrTo: number;
  keywordLine: number;
  flagLines: number[];
  previousLines: number[];
}

export interface PoFile {
  lines: string[];
  eol: string;
  charset: string;
  entries: PoEntry[];
  header: Map<string, string>;
  plural: PluralForms | null;
  pluralExamples: number[][];
  problems: Problem[];
}

const ESCAPES: Record<string, string> = { n: '\n', t: '\t', b: '\b', r: '\r', f: '\f', v: '\v', a: '\x07', '\\': '\\', '"': '"' };

/** Sceglie la codifica dall'intestazione; CHARSET (nei .pot) e l'assenza valgono UTF-8. */
export function decodePo(bytes: Uint8Array): { text: string; charset: string; unknown: string | null; invalid: boolean } {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 16_384));
  const declared = /charset=([A-Za-z0-9._:-]+)/.exec(head)?.[1] ?? '';
  let charset = !declared || declared === 'CHARSET' ? 'utf-8' : declared.toLowerCase();
  let decoder: TextDecoder;
  let unknown: string | null = null;
  try {
    decoder = new TextDecoder(charset, { ignoreBOM: true });
  } catch {
    unknown = declared;
    charset = 'utf-8';
    decoder = new TextDecoder(charset, { ignoreBOM: true });
  }
  // byte non validi nella codifica dichiarata: salvando andrebbero persi, quindi si avvisa
  let invalid = false;
  try {
    new TextDecoder(charset, { fatal: true }).decode(bytes);
  } catch {
    invalid = true;
  }
  return { text: decoder.decode(bytes), charset, unknown, invalid };
}

/** Legge le stringhe fra virgolette di un pezzo di riga; gli escape numerici sono byte della codifica del file. */
function readStrings(part: string, charset: string): { value: string; error: 'string' | 'escape' | null; detail: string } {
  let value = '';
  let error: 'string' | 'escape' | null = null;
  let detail = '';
  let i = 0;
  let bytes: number[] = [];
  const flush = (): void => {
    if (bytes.length === 0) return;
    value += new TextDecoder(charset).decode(new Uint8Array(bytes));
    bytes = [];
  };
  let found = false;
  while (i < part.length) {
    const c = part[i];
    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }
    if (c !== '"') return { value, error: 'string', detail: part.trim() };
    found = true;
    i++;
    let closed = false;
    while (i < part.length) {
      const ch = part[i++];
      if (ch === '"') {
        closed = true;
        break;
      }
      if (ch !== '\\') {
        flush();
        value += ch;
        continue;
      }
      const e = part[i] ?? '';
      const octal = /^[0-7]{1,3}/.exec(part.slice(i, i + 3));
      const hex = e === 'x' ? /^x([0-9a-fA-F]+)/.exec(part.slice(i)) : null;
      if (octal) {
        bytes.push(parseInt(octal[0], 8) & 0xff);
        i += octal[0].length;
      } else if (hex) {
        bytes.push(parseInt(hex[1].slice(-2), 16));
        i += hex[0].length;
      } else if (Object.hasOwn(ESCAPES, e)) {
        flush();
        value += ESCAPES[e];
        i++;
      } else {
        flush();
        error = 'escape';
        detail = '\\' + e;
        value += e;
        i++;
      }
    }
    if (!closed) return { value, error: 'string', detail: part.trim() };
  }
  flush();
  return found ? { value, error, detail } : { value, error: 'string', detail: part.trim() };
}

interface Draft extends PoEntry {
  hasMsgid: boolean;
  hasMsgstr: boolean;
}

export function parsePo(input: string, charset = 'utf-8', unknownCharset: string | null = null): PoFile {
  const problems: Problem[] = [];
  const add = (line: number, code: ProblemCode, detail = ''): void => {
    if (problems.length < MAX_PROBLEMS) problems.push({ line: line + 1, code, detail: detail.slice(0, 80) });
  };
  let text = input;
  if (text.startsWith('\ufeff')) {
    text = text.slice(1);
    add(0, 'bom');
  }
  if (unknownCharset) add(0, 'charset', unknownCharset);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r\n|\n/);
  const entries: PoEntry[] = [];
  const header = new Map<string, string>();
  const seen = new Set<string>();
  let headerLine = 0;
  let draft: Draft | null = null;
  /** Campo a cui si aggiungono le righe di continuazione. */
  let target: ((s: string) => void) | null = null;
  let truncated = false;

  const fresh = (line: number): Draft => ({
    id: 0, line: line + 1, obsolete: false, translatorComments: [], extractedComments: [], references: [], flags: [], previous: [],
    context: null, msgid: '', msgidPlural: null, msgstr: [], msgstrFrom: -1, msgstrTo: -1, keywordLine: -1, flagLines: [], previousLines: [],
    hasMsgid: false, hasMsgstr: false,
  });

  const close = (): void => {
    const d = draft;
    draft = null;
    target = null;
    if (!d || d.keywordLine < 0) return;
    if (!d.hasMsgid) return add(d.keywordLine, 'missingMsgid');
    if (!d.hasMsgstr) return add(d.keywordLine, 'missingMsgstr', d.msgid);
    const { hasMsgid, hasMsgstr, ...entry } = d;
    if (!entry.obsolete && entry.msgid === '' && entry.context === null && !seen.has('\u0000')) {
      seen.add('\u0000');
      headerLine = entry.keywordLine;
      for (const row of (entry.msgstr[0] ?? '').split('\n')) {
        const at = row.indexOf(':');
        if (at > 0) header.set(row.slice(0, at).trim().toLowerCase(), row.slice(at + 1).trim());
      }
      return;
    }
    if (entries.length >= MAX_ENTRIES) {
      if (!truncated) add(entry.keywordLine, 'tooMany', String(MAX_ENTRIES));
      truncated = true;
      return;
    }
    if (!entry.obsolete) {
      const key = entry.context === null ? '\u0001' + entry.msgid : entry.context + '\u0004' + entry.msgid;
      if (seen.has(key)) add(entry.keywordLine, 'duplicate', entry.msgid);
      seen.add(key);
    }
    entry.id = entries.length;
    entries.push(entry);
  };

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (line === '') {
      close();
      continue;
    }
    let obsolete = false;
    if (line.startsWith('#~')) {
      obsolete = true;
      line = line.slice(2).trim();
      if (line === '') continue;
      if (line.startsWith('|')) line = '#' + line;
    }
    if (line.startsWith('#')) {
      // un commento dopo il msgstr apre la voce successiva anche senza riga vuota
      if (draft?.hasMsgstr) close();
      draft ??= fresh(i);
      target = null;
      if (obsolete) draft.obsolete = true;
      const kind = line[1] ?? '';
      const body = line.slice(2).trim();
      if (kind === '.') draft.extractedComments.push(body);
      else if (kind === ':') draft.references.push(...body.split(/\s+/).filter(Boolean));
      else if (kind === ',') {
        draft.flags.push(...body.split(',').map((f) => f.trim()).filter(Boolean));
        draft.flagLines.push(i);
      } else if (kind === '|') {
        draft.previous.push(body);
        draft.previousLines.push(i);
      } else draft.translatorComments.push(line.slice(1).replace(/^ /, ''));
      continue;
    }
    if (line.startsWith('"')) {
      if (!target || !draft) {
        add(i, 'orphan', line);
        continue;
      }
      const r = readStrings(line, charset);
      if (r.error) add(i, r.error, r.detail);
      target(r.value);
      if (draft.hasMsgstr) draft.msgstrTo = i + 1;
      continue;
    }
    const m = /^(msgctxt|msgid_plural|msgid|msgstr)(?:\s*\[\s*(\d+)\s*\])?(?=[\s"]|$)(.*)$/.exec(line);
    if (!m || (m[2] !== undefined && (m[1] !== 'msgstr' || Number(m[2]) > 9))) {
      add(i, 'keyword', line);
      target = null;
      continue;
    }
    const [, keyword, index, rest] = m;
    if (draft?.hasMsgstr && keyword !== 'msgstr' && keyword !== 'msgid_plural') close();
    draft ??= fresh(i);
    const d: Draft = draft;
    if (d.keywordLine < 0) {
      d.keywordLine = i;
      d.line = i + 1;
    }
    if (obsolete) d.obsolete = true;
    const r = readStrings(rest, charset);
    if (r.error) add(i, r.error, r.detail);
    if (keyword === 'msgctxt') {
      if (d.hasMsgid) add(i, 'order', keyword);
      d.context = r.value;
      target = (s) => (d.context += s);
    } else if (keyword === 'msgid') {
      if (d.hasMsgid) add(i, 'order', keyword);
      d.hasMsgid = true;
      d.msgid = r.value;
      target = (s) => (d.msgid += s);
    } else if (keyword === 'msgid_plural') {
      if (!d.hasMsgid || d.hasMsgstr) add(i, 'order', keyword);
      d.msgidPlural = r.value;
      target = (s) => (d.msgidPlural += s);
    } else {
      const n = index === undefined ? 0 : Number(index);
      const plural = d.msgidPlural !== null;
      if (plural !== (index !== undefined) || d.msgstr[n] !== undefined) add(i, 'order', index === undefined ? 'msgstr' : `msgstr[${n}]`);
      if (!d.hasMsgstr) d.msgstrFrom = i;
      d.hasMsgstr = true;
      d.msgstrTo = i + 1;
      while (d.msgstr.length < n) d.msgstr.push('');
      d.msgstr[n] = r.value;
      target = (s) => (d.msgstr[n] += s);
    }
  }
  close();

  let plural: PluralForms | null = null;
  let examples: number[][] = [];
  const declared = header.get('plural-forms');
  const hasPlural = entries.some((e) => !e.obsolete && e.msgidPlural !== null);
  // il modello .pot ha i segnaposto «INTEGER» ed «EXPRESSION»: non è un errore
  if (declared && !/INTEGER|EXPRESSION/.test(declared)) {
    plural = parsePluralForms(declared);
    if (!plural) add(headerLine, 'pluralHeader', declared);
    else {
      const ex = pluralExamples(plural);
      examples = ex.values;
      if (ex.outOfRange !== null) add(headerLine, 'pluralRange', String(ex.outOfRange));
    }
  } else if (hasPlural) add(headerLine, 'pluralMissing');

  return { lines, eol, charset, entries, header, plural, pluralExamples: examples, problems };
}

export function parsePoBytes(bytes: Uint8Array): PoFile {
  const d = decodePo(bytes);
  const file = parsePo(d.text, d.charset, d.unknown);
  if (d.invalid) file.problems.unshift({ line: 1, code: 'bytes', detail: d.charset });
  return file;
}

// --- stato e controlli ----------------------------------------------------------------------------------------

export type Status = 'translated' | 'fuzzy' | 'untranslated' | 'obsolete';

export const isFuzzy = (e: PoEntry): boolean => e.flags.includes('fuzzy');

/** Una voce al plurale è tradotta solo se tutte le forme sono piene. */
export function statusOf(e: PoEntry): Status {
  if (e.obsolete) return 'obsolete';
  if (e.msgstr.every((s) => s === '')) return 'untranslated';
  if (isFuzzy(e)) return 'fuzzy';
  return e.msgstr.some((s) => s === '') ? 'untranslated' : 'translated';
}

export type IssueKind = 'missing' | 'extra' | 'order' | 'startNewline' | 'endNewline' | 'forms';

export interface Issue {
  kind: IssueKind;
  /** Indice della forma plurale, -1 se la voce è singolare. */
  form: number;
  detail: string;
}

const PRINTF = /%%|%(?:(\d+)\$)?(\([^)]*\))?([-+#0']*(?:\*|\d+)?(?:\.(?:\*|\d+))?)((?:hh|h|ll|l|L|z|j|q)?[bcdiouxXeEfFgGaAsSpr@])/g;
const BRACES = /\$\{[\w.-]+\}|\{\{\s*[\w.-]+\s*\}\}|\{[\w.-]*(?:![rsa])?(?::[^{}]*)?\}/g;

export interface Placeholders {
  /** printf senza nome: posizione -> conversione. */
  positional: Map<number, string>;
  /** Segnaposto con nome, come sono scritti. */
  named: Set<string>;
  /** Vero se si usa la forma «%1$s». */
  numbered: boolean;
}

export function placeholders(text: string, printf = true): Placeholders {
  const positional = new Map<number, string>();
  const named = new Set<string>();
  let numbered = false;
  let next = 1;
  if (printf) {
    for (const m of text.matchAll(PRINTF)) {
      if (m[0] === '%%') continue;
      if (m[2]) named.add(m[0]);
      else {
        if (m[1]) numbered = true;
        positional.set(m[1] ? Number(m[1]) : next++, m[4]);
      }
    }
  }
  for (const m of text.replace(/\{\{(?![\s\w])|(?<![\s\w}])\}\}/g, ' ').matchAll(BRACES)) named.add(m[0]);
  return { positional, named, numbered };
}

/** Segnaposto e a capo di una traduzione confrontati con il testo originale. Vuote e obsolete non si controllano. */
export function checkEntry(e: PoEntry, file: Pick<PoFile, 'plural' | 'pluralExamples'>): Issue[] {
  if (e.obsolete || e.msgstr.every((s) => s === '')) return [];
  const printf = !e.flags.some((f) => /^no-(c|python|php|objc)-format$/.test(f));
  const issues: Issue[] = [];
  const isPlural = e.msgidPlural !== null;
  if (isPlural && file.plural && e.msgstr.length !== file.plural.nplurals) {
    issues.push({ kind: 'forms', form: -1, detail: `${e.msgstr.length}/${file.plural.nplurals}` });
  }
  e.msgstr.forEach((translation, i) => {
    if (translation === '') return;
    const form = isPlural ? i : -1;
    const values = file.pluralExamples[i] ?? [];
    // la forma che vale solo per n = 1 segue il singolare
    const singular = !isPlural || (values.length === 1 && values[0] === 1) || (!file.plural && i === 0);
    const source = singular ? e.msgid : (e.msgidPlural as string);
    if (source.startsWith('\n') !== translation.startsWith('\n')) issues.push({ kind: 'startNewline', form, detail: '' });
    if (source.endsWith('\n') !== translation.endsWith('\n')) issues.push({ kind: 'endNewline', form, detail: '' });
    const ref = placeholders(source, printf);
    const got = placeholders(translation, printf);
    const other = isPlural ? placeholders(singular ? (e.msgidPlural as string) : e.msgid, printf) : null;
    // in una forma che vale per un solo numero («un file», «nessun file») il conteggio si può omettere
    const mayOmit = isPlural && values.length === 1;
    const missing: string[] = [];
    const extra: string[] = [];
    for (const [pos, conv] of ref.positional) {
      if (got.positional.get(pos) === conv) continue;
      if (got.positional.has(pos) || !mayOmit) missing.push(`%${got.numbered ? pos + '$' : ''}${conv}`);
    }
    for (const [pos, conv] of got.positional) {
      if (ref.positional.get(pos) !== conv && other?.positional.get(pos) !== conv) extra.push(`%${got.numbered ? pos + '$' : ''}${conv}`);
    }
    for (const name of ref.named) if (!got.named.has(name) && !mayOmit) missing.push(name);
    for (const name of got.named) if (!ref.named.has(name) && !other?.named.has(name)) extra.push(name);
    const sorted = (m: Map<number, string>): string => [...m.values()].sort().join();
    if (!got.numbered && got.positional.size > 1 && missing.length > 0 && sorted(got.positional) === sorted(ref.positional)) {
      issues.push({ kind: 'order', form, detail: [...ref.positional.values()].map((c) => '%' + c).join(' ') });
      return;
    }
    if (missing.length) issues.push({ kind: 'missing', form, detail: missing.join(' ') });
    if (extra.length) issues.push({ kind: 'extra', form, detail: extra.join(' ') });
  });
  return issues;
}

export interface Stats {
  total: number;
  translated: number;
  fuzzy: number;
  untranslated: number;
  obsolete: number;
  /** Percentuale intera di voci tradotte, per difetto: 100 solo se non manca niente. */
  percent: number;
}

export function computeStats(entries: readonly PoEntry[]): Stats {
  const s: Stats = { total: 0, translated: 0, fuzzy: 0, untranslated: 0, obsolete: 0, percent: 0 };
  for (const e of entries) {
    const st = statusOf(e);
    s[st]++;
    if (st !== 'obsolete') s.total++;
  }
  s.percent = s.total > 0 ? Math.floor((s.translated * 100) / s.total) : 0;
  return s;
}

export function matchesSearch(e: PoEntry, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [e.msgid, e.msgidPlural ?? '', e.context ?? '', ...e.msgstr, ...e.references, ...e.translatorComments, ...e.extractedComments]
    .some((s) => s.toLowerCase().includes(q));
}

// --- scrittura ------------------------------------------------------------------------------------------------

const NAMED: Record<string, string> = { '\\': '\\\\', '"': '\\"', '\n': '\\n', '\t': '\\t', '\r': '\\r', '\b': '\\b', '\f': '\\f', '\v': '\\v', '\x07': '\\a' };

export function escapePo(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\\"\u0000-\u001f\u007f]/g, (c) => NAMED[c] ?? '\\' + c.charCodeAt(0).toString(8).padStart(3, '0'));
}

const WIDTH = 77;

/** Righe di una parola chiave, a capo come fa gettext: dopo ogni \n e agli spazi oltre la larghezza. */
export function formatString(keyword: string, value: string): string[] {
  const segments = value.split(/(?<=\n)/);
  const single = `${keyword} "${escapePo(value)}"`;
  if (segments.length <= 1 && single.length <= WIDTH + 2) return [single];
  const out = [`${keyword} ""`];
  for (const segment of segments) {
    let row = '';
    for (const word of segment.split(/(?<= )/)) {
      const piece = escapePo(word);
      if (row && row.length + piece.length > WIDTH) {
        out.push(`"${row}"`);
        row = '';
      }
      row += piece;
    }
    out.push(`"${row}"`);
  }
  return out;
}

export interface Edit {
  msgstr: string[];
  fuzzy: boolean;
}

export const isChanged = (e: PoEntry, edit: Edit): boolean =>
  edit.fuzzy !== isFuzzy(e) || edit.msgstr.some((s, i) => s !== (e.msgstr[i] ?? ''));

export function applyEdit(e: PoEntry, edit: Edit): PoEntry {
  const flags = e.flags.filter((f) => f !== 'fuzzy');
  return { ...e, msgstr: edit.msgstr, flags: edit.fuzzy ? ['fuzzy', ...flags] : flags };
}

/** Numero di forme da mostrare per una voce. */
export function formCount(e: PoEntry, plural: PluralForms | null): number {
  return e.msgidPlural === null ? 1 : Math.max(e.msgstr.length, plural?.nplurals ?? 2);
}

/**
 * Riscrive il file: le voci non modificate restano identiche riga per riga. L'uscita è sempre UTF-8,
 * quindi se il file era in un'altra codifica si aggiorna l'intestazione.
 */
export function serializePo(file: PoFile, edits: ReadonlyMap<number, Edit>): string {
  const replace = new Map<number, string[]>();
  for (const e of file.entries) {
    const edit = edits.get(e.id);
    if (!edit || e.obsolete || !isChanged(e, edit)) continue;
    const out: string[] = [];
    if (e.msgidPlural === null) out.push(...formatString('msgstr', edit.msgstr[0] ?? ''));
    else edit.msgstr.forEach((s, i) => out.push(...formatString(`msgstr[${i}]`, s)));
    replace.set(e.msgstrFrom, out);
    for (let i = e.msgstrFrom + 1; i < e.msgstrTo; i++) replace.set(i, []);
    if (edit.fuzzy === isFuzzy(e)) continue;
    const flags = applyEdit(e, edit).flags;
    const flagRow = flags.length ? [`#, ${flags.join(', ')}`] : [];
    if (e.flagLines.length) {
      replace.set(e.flagLines[0], flagRow);
      for (const i of e.flagLines.slice(1)) replace.set(i, []);
    } else {
      const at = e.previousLines[0] ?? e.keywordLine;
      replace.set(at, [...flagRow, ...(replace.get(at) ?? [file.lines[at]])]);
    }
    // tolto «fuzzy», il testo precedente (#|) non serve più
    if (!edit.fuzzy) {
      for (const i of e.previousLines) replace.set(i, []);
    }
  }
  const lines = file.lines.flatMap((line, i) => replace.get(i) ?? [line]);
  const text = lines.join(file.eol);
  return file.charset === 'utf-8' ? text : text.replace(/(charset=)[A-Za-z0-9._:-]+/, '$1UTF-8');
}

/** CSV (RFC 4180) con una riga per forma. Con `protect` le celle che un foglio di calcolo leggerebbe come formule hanno un apostrofo davanti. */
export function toCsv(entries: readonly PoEntry[], protect: boolean): string {
  const cell = (v: string): string => {
    const s = protect && /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [['msgctxt', 'msgid', 'msgid_plural', 'form', 'msgstr', 'status', 'references', 'comments']];
  for (const e of entries) {
    e.msgstr.forEach((s, i) => {
      rows.push([
        e.context ?? '', e.msgid, e.msgidPlural ?? '', e.msgidPlural === null ? '' : String(i), s, statusOf(e),
        e.references.join(' '), [...e.translatorComments, ...e.extractedComments].join('\n'),
      ]);
    });
  }
  return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export const SAMPLE_PO = String.raw`msgid ""
msgstr ""
"Content-Type: text/plain; charset=UTF-8\n"
"Language: it\n"
"Plural-Forms: nplurals=2; plural=(n != 1);\n"

#. Titolo della finestra
#: src/app.c:12
msgid "Welcome, %s!"
msgstr "Benvenuto, %s!"

#: src/files.c:40
#, c-format
msgid "%d file deleted"
msgid_plural "%d files deleted"
msgstr[0] "%d file eliminato"
msgstr[1] "%d file eliminati"

msgctxt "menu"
msgid "Open"
msgstr "Apri"

#, fuzzy
#| msgid "Save file"
msgid "Save all files"
msgstr "Salva il file"

#: src/user.py:8
msgid "Hello {name}, you have {count} messages"
msgstr "Ciao {nome}, hai {count} messaggi"

msgid "Settings"
msgstr ""

#~ msgid "Old label"
#~ msgstr "Vecchia etichetta"
`;
