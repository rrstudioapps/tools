// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Lettura di diff unificati e di patch git, righe per le due viste e applicazione della patch a un testo. */
import { DEFAULT_OPTIONS, inlineDiff, type Seg } from '../text-diff/diff-core';

export const MAX_PATCH_CHARS = 5_000_000;
/** Oltre questa lunghezza non si cercano le differenze dentro la riga. */
const MAX_INLINE_CHARS = 2000;
/** Righe prima e dopo il punto atteso in cui cercare il contesto più simile quando un blocco non si applica. */
const NEAR = 500;

export type LineKind = ' ' | '+' | '-';

export interface DiffLine {
  kind: LineKind;
  text: string;
  /** «\ No newline at end of file» dopo questa riga. */
  noEol: boolean;
}

export interface Hunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  section: string;
  lines: DiffLine[];
}

export type FileStatus = 'modified' | 'added' | 'deleted' | 'renamed' | 'copied';

export interface DiffFile {
  /** Vuoto per un blocco incollato senza intestazioni; per un file aggiunto coincide con il nuovo. */
  oldPath: string;
  newPath: string;
  status: FileStatus;
  binary: boolean;
  oldMode: string;
  newMode: string;
  similarity: number | null;
  hunks: Hunk[];
  added: number;
  removed: number;
}

export type WarningCode = 'truncated' | 'counts' | 'extra' | 'combined' | 'header';

export interface Warning {
  /** Riga del testo incollato (da 1). */
  line: number;
  code: WarningCode;
}

export interface Patch {
  files: DiffFile[];
  warnings: Warning[];
  added: number;
  removed: number;
}

const HUNK = /^@@ -(\d{1,9})(?:,(\d{1,9}))? \+(\d{1,9})(?:,(\d{1,9}))? @@ ?(.*)$/;

/** Toglie le virgolette di git (`core.quotepath`): sequenze C e byte in ottale da leggere come UTF-8. */
export function unquotePath(raw: string): string {
  if (raw.length < 2 || !raw.startsWith('"') || !raw.endsWith('"')) return raw;
  const bytes: number[] = [];
  const encoder = new TextEncoder();
  const simple: Record<string, number> = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '\\': 92, '"': 34 };
  for (const m of raw.slice(1, -1).matchAll(/\\([0-7]{3})|\\(.)|([^\\]+)/gsu)) {
    if (m[1]) bytes.push(parseInt(m[1], 8) & 255);
    else if (m[2]) bytes.push(...(Object.hasOwn(simple, m[2]) ? [simple[m[2]]] : encoder.encode(m[2])));
    else bytes.push(...encoder.encode(m[3]));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** Percorso di una riga `---` / `+++`: senza data, senza virgolette; `null` per /dev/null. */
function headerPath(line: string): string | null {
  let value = line.slice(4);
  const quoted = /^"(?:\\.|[^"\\])*"/.exec(value);
  value = quoted ? unquotePath(quoted[0]) : value.split('\t')[0].replace(/ +\d{4}-\d\d-\d\d \d\d:\d\d:\d\d.*$/, '').trimEnd();
  return value === '/dev/null' ? null : value;
}

/** Percorsi dalla riga `diff --git`: servono quando mancano `---`/`+++` (binari, sole modalità). */
function gitPaths(rest: string): [string, string] | null {
  const quoted = /^("(?:\\.|[^"\\])*"|.+?) ("(?:\\.|[^"\\])*")$/.exec(rest) ?? /^("(?:\\.|[^"\\])*") (.+)$/.exec(rest);
  if (quoted) return [strip(unquotePath(quoted[1])), strip(unquotePath(quoted[2]))];
  // con spazi nei nomi la riga è ambigua: se i due percorsi sono uguali, sono le due metà
  const half = (rest.length - 1) / 2;
  if (Number.isInteger(half) && strip(rest.slice(0, half)) === strip(rest.slice(half + 1))) {
    return [strip(rest.slice(0, half)), strip(rest.slice(half + 1))];
  }
  const m = /^(.+?) ([biw2]\/.+)$/.exec(rest);
  return m ? [strip(m[1]), strip(m[2])] : null;
}

const strip = (path: string): string => path.replace(/^[abciwo12]\//, '');

function newFile(oldPath: string, path: string): DiffFile {
  return { oldPath, newPath: path, status: 'modified', binary: false, oldMode: '', newMode: '', similarity: null, hunks: [], added: 0, removed: 0 };
}

export function parsePatch(text: string): Patch {
  const lines = text.split('\n').map((l) => (l.endsWith('\r') ? l.slice(0, -1) : l));
  if (lines[lines.length - 1] === '') lines.pop();
  const files: DiffFile[] = [];
  const warnings: Warning[] = [];
  let file: DiffFile | null = null;
  /** Il file corrente viene da `diff --git` e aspetta ancora `---`/`+++`. */
  let gitOpen = false;
  let i = 0;

  const start = (f: DiffFile): DiffFile => {
    files.push(f);
    return (file = f);
  };

  while (i < lines.length) {
    const line = lines[i];
    let m: RegExpExecArray | null;
    if (line.startsWith('diff --git ')) {
      const paths = gitPaths(line.slice(11));
      start(newFile(paths?.[0] ?? '', paths?.[1] ?? ''));
      gitOpen = true;
      i++;
    } else if (/^diff --(cc|combined) /.test(line) || line.startsWith('@@@')) {
      warnings.push({ line: i + 1, code: 'combined' });
      file = null;
      gitOpen = false;
      i++;
      while (i < lines.length && !lines[i].startsWith('diff ')) i++;
    } else if (line.startsWith('--- ') && lines[i + 1]?.startsWith('+++ ')) {
      let from = headerPath(line);
      let to = headerPath(lines[i + 1]);
      const prefixed = gitOpen || ((from === null || from.startsWith('a/')) && (to === null || to.startsWith('b/')));
      if (prefixed) {
        from = from === null ? null : strip(from);
        to = to === null ? null : strip(to);
      }
      const current: DiffFile = gitOpen && file ? file : start(newFile('', ''));
      if (from === null) current.status = 'added';
      else if (to === null) current.status = 'deleted';
      // con git il nome cambia solo se lo dicono le intestazioni; un `diff -u` confronta spesso nomi diversi
      current.oldPath = from ?? to ?? '';
      current.newPath = to ?? from ?? '';
      gitOpen = false;
      i += 2;
    } else if ((m = HUNK.exec(line))) {
      gitOpen = false;
      i = readHunk(lines, i, m, file ?? start(newFile('', '')), warnings);
    } else {
      if (line.startsWith('@@ ')) warnings.push({ line: i + 1, code: 'header' });
      else if (file && gitOpen) readExtended(file, line);
      else if (/^Binary files .+ differ$/.test(line)) start(binaryFile(line));
      i++;
    }
  }
  return {
    files,
    warnings,
    added: files.reduce((s, f) => s + f.added, 0),
    removed: files.reduce((s, f) => s + f.removed, 0),
  };
}

function binaryFile(line: string): DiffFile {
  const m = /^Binary files (.+) and (.+) differ$/.exec(line);
  const from = headerPath(`--- ${m?.[1] ?? ''}`);
  const to = headerPath(`+++ ${m?.[2] ?? ''}`);
  const f = newFile(strip(from ?? to ?? ''), strip(to ?? from ?? ''));
  f.binary = true;
  f.status = from === null ? 'added' : to === null ? 'deleted' : 'modified';
  return f;
}

/** Intestazioni estese di git fra `diff --git` e il contenuto. */
function readExtended(file: DiffFile, line: string): void {
  const m = /^(old mode|new mode|deleted file mode|new file mode|rename from|rename to|copy from|copy to|similarity index) (.+)$/.exec(line);
  if (!m) {
    if (line === 'GIT binary patch' || /^Binary files .+ differ$/.test(line)) file.binary = true;
    return;
  }
  const value = m[2];
  switch (m[1]) {
    case 'old mode':
      file.oldMode = value;
      break;
    case 'new mode':
      file.newMode = value;
      break;
    case 'deleted file mode':
      file.oldMode = value;
      file.status = 'deleted';
      break;
    case 'new file mode':
      file.newMode = value;
      file.status = 'added';
      break;
    case 'rename from':
    case 'copy from':
      file.oldPath = unquotePath(value);
      break;
    case 'rename to':
    case 'copy to':
      file.newPath = unquotePath(value);
      file.status = m[1] === 'rename to' ? 'renamed' : 'copied';
      break;
    default:
      file.similarity = parseInt(value, 10);
  }
}

function readHunk(lines: string[], at: number, m: RegExpExecArray, file: DiffFile, warnings: Warning[]): number {
  const hunk: Hunk = {
    oldStart: Number(m[1]),
    oldLines: m[2] === undefined ? 1 : Number(m[2]),
    newStart: Number(m[3]),
    newLines: m[4] === undefined ? 1 : Number(m[4]),
    section: m[5],
    lines: [],
  };
  file.hunks.push(hunk);
  let oldLeft = hunk.oldLines;
  let newLeft = hunk.newLines;
  let i = at + 1;
  const noEol = (): void => {
    const last = hunk.lines[hunk.lines.length - 1];
    if (last) last.noEol = true;
  };
  while (oldLeft > 0 || newLeft > 0) {
    const line = lines[i];
    // una riga vuota è un contesto vuoto a cui un editor ha tolto lo spazio
    const kind = line === undefined ? undefined : line === '' ? ' ' : line[0];
    if (kind === '\\') {
      noEol();
      i++;
      continue;
    }
    if (kind !== ' ' && kind !== '+' && kind !== '-') {
      warnings.push({ line: i + 1, code: 'truncated' });
      return i;
    }
    if (kind !== '+') oldLeft--;
    if (kind !== '-') newLeft--;
    if (oldLeft < 0 || newLeft < 0) {
      warnings.push({ line: i + 1, code: 'counts' });
      return i + 1;
    }
    hunk.lines.push({ kind, text: line.slice(1), noEol: false });
    if (kind === '+') file.added++;
    if (kind === '-') file.removed++;
    i++;
  }
  if (lines[i]?.startsWith('\\')) {
    noEol();
    i++;
  }
  const next = lines[i];
  // «-- » è la firma di format-patch, «--- » l'intestazione del file seguente
  if (next !== undefined && /^[ +-]/.test(next) && !/^(-- ?$|---( |$))/.test(next)) warnings.push({ line: i + 1, code: 'extra' });
  return i;
}

// --- viste ---

export interface Cell {
  no: number;
  kind: LineKind;
  text: string;
  noEol: boolean;
  /** Pezzi cambiati dentro la riga, quando è accoppiata con una dell'altro lato. */
  segs: Seg[] | null;
}

export interface SplitRow {
  left: Cell | null;
  right: Cell | null;
}

/** Righe affiancate: le righe tolte e aggiunte di uno stesso blocco stanno una accanto all'altra. */
export function splitRows(hunk: Hunk): SplitRow[] {
  const rows: SplitRow[] = [];
  let oldNo = hunk.oldStart;
  let newNo = hunk.newStart;
  let dels: Cell[] = [];
  let adds: Cell[] = [];
  const cell = (l: DiffLine, no: number): Cell => ({ no, kind: l.kind, text: l.text, noEol: l.noEol, segs: null });
  const flush = (): void => {
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
      const left = dels[k] ?? null;
      const right = adds[k] ?? null;
      if (left && right && left.text.length <= MAX_INLINE_CHARS && right.text.length <= MAX_INLINE_CHARS) {
        const inline = inlineDiff(left.text, right.text, DEFAULT_OPTIONS);
        if (inline) {
          left.segs = inline.aSegs;
          right.segs = inline.bSegs;
        }
      }
      rows.push({ left, right });
    }
    dels = [];
    adds = [];
  };
  for (const l of hunk.lines) {
    if (l.kind === '-') dels.push(cell(l, oldNo++));
    else if (l.kind === '+') adds.push(cell(l, newNo++));
    else {
      flush();
      rows.push({ left: cell(l, oldNo++), right: cell(l, newNo++) });
    }
  }
  flush();
  return rows;
}

export interface UnifiedRow {
  oldNo: number | null;
  newNo: number | null;
  cell: Cell;
}

/** Vista unita: stesso ordine del diff, con i numeri di entrambi i lati e le differenze interne della vista affiancata. */
export function unifiedRows(hunk: Hunk): UnifiedRow[] {
  const out: UnifiedRow[] = [];
  let dels: UnifiedRow[] = [];
  let adds: UnifiedRow[] = [];
  const flush = (): void => {
    out.push(...dels, ...adds);
    dels = [];
    adds = [];
  };
  for (const { left, right } of splitRows(hunk)) {
    if (left && left.kind === ' ') {
      flush();
      out.push({ oldNo: left.no, newNo: right?.no ?? null, cell: left });
      continue;
    }
    if (left) dels.push({ oldNo: left.no, newNo: null, cell: left });
    if (right) adds.push({ oldNo: null, newNo: right.no, cell: right });
  }
  flush();
  return out;
}

// --- applicazione ---

export interface ApplyFailure {
  /** `mismatch`: il contesto non c'è; `applied`: il testo ha già le modifiche; `empty`: nessun blocco da applicare. */
  code: 'mismatch' | 'applied' | 'empty' | 'binary';
  /** Blocco (da 1). */
  hunk: number;
  /** Riga del testo (da 1) in cui sta la prima differenza. */
  line: number;
  expected: string;
  /** `null` se il testo finisce prima. */
  found: string | null;
  /** La differenza è solo negli spazi. */
  whitespace: boolean;
}

export type ApplyResult =
  | { ok: true; text: string; offsets: { hunk: number; offset: number }[] }
  | { ok: false; error: ApplyFailure };

function reverseHunk(h: Hunk): Hunk {
  const flip: Record<LineKind, LineKind> = { ' ': ' ', '+': '-', '-': '+' };
  return {
    oldStart: h.newStart,
    oldLines: h.newLines,
    newStart: h.oldStart,
    newLines: h.oldLines,
    section: h.section,
    lines: h.lines.map((l) => ({ ...l, kind: flip[l.kind] })),
  };
}

const matches = (lines: readonly string[], at: number, block: readonly DiffLine[]): boolean =>
  at >= 0 && at + block.length <= lines.length && block.every((l, k) => lines[at + k] === l.text);

/** Posizione più vicina a `expected` (non prima di `min`) in cui il blocco combacia, oppure -1. */
function locate(lines: readonly string[], block: readonly DiffLine[], expected: number, min: number): number {
  const last = lines.length - block.length;
  const reach = Math.max(Math.abs(expected - min), Math.abs(last - expected));
  for (let d = 0; d <= reach; d++) {
    const after = expected + d;
    if (after >= min && after <= last && matches(lines, after, block)) return after;
    const before = expected - d;
    if (d > 0 && before >= min && before <= last && matches(lines, before, block)) return before;
  }
  return -1;
}

function failure(lines: readonly string[], block: readonly DiffLine[], expected: number, min: number, hunk: number): ApplyFailure {
  // il punto che assomiglia di più, fra quelli vicini a dove il blocco dovrebbe stare
  const center = Math.min(Math.max(expected, min), lines.length);
  let best = center;
  let bestScore = -1;
  for (let at = Math.max(min, center - NEAR); at <= Math.min(lines.length, center + NEAR); at++) {
    let score = 0;
    for (let k = 0; k < block.length; k++) if (lines[at + k] === block[k].text) score++;
    if (score > bestScore || (score === bestScore && Math.abs(at - center) < Math.abs(best - center))) {
      best = at;
      bestScore = score;
    }
  }
  const k = Math.max(0, block.findIndex((l, j) => lines[best + j] !== l.text));
  const expectedText = block[k]?.text ?? '';
  const found = best + k < lines.length ? lines[best + k] : null;
  return {
    code: 'mismatch',
    hunk,
    line: best + k + 1,
    expected: expectedText,
    found,
    whitespace: found !== null && found.replace(/\s+/g, '') === expectedText.replace(/\s+/g, ''),
  };
}

export function applyPatch(original: string, file: DiffFile, reverse = false): ApplyResult {
  const fail = (code: ApplyFailure['code'], hunk = 0): ApplyResult => ({
    ok: false,
    error: { code, hunk, line: 0, expected: '', found: null, whitespace: false },
  });
  if (file.binary) return fail('binary');
  if (file.hunks.length === 0) return fail('empty');
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const endsWithEol = original.endsWith('\n');
  const lines = original === '' ? [] : original.split(/\r?\n/);
  if (endsWithEol) lines.pop();

  const out: string[] = [];
  const offsets: { hunk: number; offset: number }[] = [];
  let cursor = 0;
  let offset = 0;
  let trailing = endsWithEol || lines.length === 0;
  const hunks = reverse ? file.hunks.map(reverseHunk) : file.hunks;
  for (let n = 0; n < hunks.length; n++) {
    const h = hunks[n];
    const before = h.lines.filter((l) => l.kind !== '+');
    const after = h.lines.filter((l) => l.kind !== '-');
    // senza righe vecchie, «inizio» è la riga dopo cui inserire
    const nominal = before.length ? h.oldStart - 1 : h.oldStart;
    const expected = nominal + offset;
    let pos: number;
    if (before.length) pos = locate(lines, before, expected, cursor);
    else pos = expected >= cursor && expected <= lines.length ? expected : -1;
    if (pos < 0) {
      // le righe nuove stanno già al loro posto: la patch è stata applicata prima
      const newNominal = (after.length ? h.newStart - 1 : h.newStart) + offset;
      if (after.length && matches(lines, newNominal, after)) return fail('applied', n + 1);
      return { ok: false, error: failure(lines, before, expected, cursor, n + 1) };
    }
    offset = pos - nominal;
    if (offset !== 0) offsets.push({ hunk: n + 1, offset });
    for (let k = cursor; k < pos; k++) out.push(lines[k]);
    for (const l of after) out.push(l.text);
    cursor = pos + before.length;
    if (cursor === lines.length) {
      // il blocco tocca la fine: i segni «No newline» dicono come finisce il risultato
      if (after[after.length - 1]?.noEol) trailing = false;
      else if (before[before.length - 1]?.noEol) trailing = true;
    }
  }
  for (let k = cursor; k < lines.length; k++) out.push(lines[k]);
  return { ok: true, text: out.join(eol) + (trailing && out.length ? eol : ''), offsets };
}
