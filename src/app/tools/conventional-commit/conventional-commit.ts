// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Messaggi di commit secondo Conventional Commits 1.0.0 (composizione e controllo). Logica pura. */

export const TYPES = ['feat', 'fix', 'docs', 'style', 'refactor', 'perf', 'test', 'build', 'ci', 'chore', 'revert'] as const;
export const MAX_MESSAGE = 20_000;
/** Lunghezze d'uso comune per la prima riga (non fanno parte della specifica). */
export const HEADER_SOFT = 50;
export const HEADER_HARD = 72;

export type Bump = 'major' | 'minor' | 'patch' | 'none';
export type IssueCode =
  | 'empty' | 'tooLong' | 'noColon' | 'type' | 'scope' | 'spaceAfterColon' | 'description'
  | 'blankAfterHeader' | 'headerSoft' | 'headerHard' | 'period' | 'unknownType'
  | 'breakingCase' | 'footerNoBlank' | 'breakingEmpty' | 'footerStart';

export interface Issue {
  code: IssueCode;
  level: 'error' | 'warning';
  line: number;
}

export interface Footer {
  token: string;
  separator: ': ' | ' #';
  value: string;
}

export interface Parsed {
  valid: boolean;
  type: string;
  scope: string;
  bang: boolean;
  description: string;
  body: string;
  footers: Footer[];
  breaking: boolean;
  bump: Bump;
  headerLength: number;
  issues: Issue[];
}

/** «token: valore» o «token #valore»; il solo «BREAKING CHANGE:» (valore vuoto o a capo) è comunque un footer. */
const FOOTER = /^(BREAKING CHANGE|[A-Za-z0-9][A-Za-z0-9-]*)(: | #|(?<=^BREAKING[ -]CHANGE):$)(.*)$/;
const BREAKING_ANY_CASE = /^breaking[ -]change(: | #)/i;

const isBreakingToken = (t: string): boolean => t === 'BREAKING CHANGE' || t === 'BREAKING-CHANGE';

export function parseCommit(input: string): Parsed {
  const out: Parsed = {
    valid: false, type: '', scope: '', bang: false, description: '', body: '', footers: [], breaking: false,
    bump: 'none', headerLength: 0, issues: [],
  };
  const add = (code: IssueCode, line = 1, level: Issue['level'] = 'error'): void => void out.issues.push({ code, level, line });
  if (input.length > MAX_MESSAGE) {
    add('tooLong');
    return out;
  }
  // come fa git: via le righe vuote all'inizio e alla fine
  const lines = input.replace(/\r\n?/g, '\n').split('\n').map((l) => l.trimEnd());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  if (!lines.length) {
    add('empty');
    return out;
  }
  parseHeader(lines[0], out, add);
  if (lines.length > 1 && lines[1]) add('blankAfterHeader', 2);

  // i footer iniziano dal primo paragrafo (dopo l'intestazione) che si apre con «token: » o «token #»
  let start = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] && !lines[i - 1] && FOOTER.test(lines[i])) {
      start = i;
      break;
    }
  }
  const bodyEnd = start < 0 ? lines.length : start;
  out.body = lines.slice(1, bodyEnd).join('\n').replace(/^\n+/, '').trimEnd();
  for (let i = 1; i < bodyEnd; i++) {
    if (!BREAKING_ANY_CASE.test(lines[i])) continue;
    if (!lines[i].startsWith('BREAKING')) add('breakingCase', i + 1, 'warning');
    else add('footerNoBlank', i + 1, 'warning');
  }
  if (start >= 0) {
    let current: Footer & { line: number } | null = null;
    const flush = (): void => {
      if (!current) return;
      const value = current.value.trim();
      if (isBreakingToken(current.token) && !value) add('breakingEmpty', current.line);
      out.footers.push({ token: current.token, separator: current.separator, value });
    };
    for (let i = start; i < lines.length; i++) {
      const m = FOOTER.exec(lines[i]);
      if (m) {
        flush();
        current = { token: m[1], separator: m[2] === ' #' ? ' #' : ': ', value: m[3], line: i + 1 };
        if (BREAKING_ANY_CASE.test(lines[i]) && !isBreakingToken(m[1])) add('breakingCase', i + 1, 'warning');
      } else if (current) {
        if (BREAKING_ANY_CASE.test(lines[i])) add('breakingCase', i + 1, 'warning');
        current.value += '\n' + lines[i];
      }
    }
    flush();
  }

  out.breaking = out.bang || out.footers.some((f) => isBreakingToken(f.token));
  out.valid = !out.issues.some((i) => i.level === 'error');
  out.bump = out.valid ? bumpFor(out.type, out.breaking) : 'none';
  return out;
}

function parseHeader(header: string, out: Parsed, add: (c: IssueCode, line?: number, level?: Issue['level']) => void): void {
  out.headerLength = [...header].length;
  if (out.headerLength > HEADER_HARD) add('headerHard', 1, 'warning');
  else if (out.headerLength > HEADER_SOFT) add('headerSoft', 1, 'warning');
  const colon = header.indexOf(':');
  if (colon < 0) return add('noColon');
  let prefix = header.slice(0, colon);
  if (prefix.endsWith('!')) {
    out.bang = true;
    prefix = prefix.slice(0, -1);
  }
  const open = prefix.indexOf('(');
  if (open >= 0) {
    const scope = prefix.slice(open + 1, -1);
    if (!prefix.endsWith(')') || !scope.trim() || /[()]/.test(scope)) add('scope');
    else out.scope = scope;
    prefix = prefix.slice(0, open);
  }
  if (!/^[^\s()!:]+$/.test(prefix)) add('type');
  else {
    out.type = prefix;
    if (!(TYPES as readonly string[]).includes(prefix.toLowerCase())) add('unknownType', 1, 'warning');
  }
  const rest = header.slice(colon + 1);
  if (!rest.trim()) return add('description');
  if (!rest.startsWith(' ')) add('spaceAfterColon');
  out.description = rest.trim();
  if (out.description.endsWith('.')) add('period', 1, 'warning');
}

export function bumpFor(type: string, breaking: boolean): Bump {
  if (breaking) return 'major';
  const t = type.toLowerCase();
  return t === 'feat' ? 'minor' : t === 'fix' ? 'patch' : 'none';
}

/** Versione successiva di «1.2.3» (anche con «v» davanti); null se non è nella forma X.Y.Z. */
export function nextVersion(current: string, bump: Bump): string | null {
  const m = /^(v?)(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.exec(current.trim());
  if (!m) return null;
  let [major, minor, patch] = [Number(m[2]), Number(m[3]), Number(m[4])];
  if (bump === 'major') [major, minor, patch] = [major + 1, 0, 0];
  else if (bump === 'minor') [minor, patch] = [minor + 1, 0];
  else if (bump === 'patch') patch += 1;
  return `${m[1]}${major}.${minor}.${patch}`;
}

export interface Draft {
  type: string;
  scope: string;
  breaking: boolean;
  description: string;
  body: string;
  breakingText: string;
  footers: string;
}

export type DraftError = 'type' | 'scope' | 'description' | 'footers';

export function draftErrors(d: Draft): DraftError[] {
  const errors: DraftError[] = [];
  if (!/^[^\s()!:]+$/.test(d.type.trim())) errors.push('type');
  if (/[()\n]/.test(d.scope)) errors.push('scope');
  if (!d.description.trim() || /\n/.test(d.description.trim())) errors.push('description');
  const first = d.footers.trim().split('\n', 1)[0];
  if (first && !FOOTER.test(first)) errors.push('footers');
  return errors;
}

export function buildCommit(d: Draft): string {
  const scope = d.scope.trim();
  const header = `${d.type.trim()}${scope ? `(${scope})` : ''}${d.breaking ? '!' : ''}: ${d.description.trim()}`;
  const footers: string[] = [];
  const breakingText = d.breakingText.trim();
  if (breakingText) footers.push(`BREAKING CHANGE: ${breakingText}`);
  if (d.footers.trim()) footers.push(d.footers.trim());
  return [header, d.body.replace(/^\s*\n/, '').trimEnd(), footers.join('\n')].filter((p) => p.trim()).join('\n\n');
}
