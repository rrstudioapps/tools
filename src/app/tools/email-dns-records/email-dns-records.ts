// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Record TXT per la posta: SPF (RFC 7208), DKIM (RFC 6376, 8301, 8463), DMARC (RFC 7489). Logica pura, nessuna ricerca DNS.
import { parseIpv4, parseIpv6 } from '../subnet-calculator/subnet';

export const MAX_INPUT = 20_000;
export const MAX_KEY = 4000;
export const SPF_MAX_LOOKUPS = 10;
export const SPF_RECOMMENDED_LENGTH = 450;

export type Level = 'error' | 'warn' | 'info';
export interface Issue {
  level: Level;
  code: string;
  params?: Record<string, string | number>;
}

const issue = (level: Level, code: string, params?: Record<string, string | number>): Issue => (params ? { level, code, params } : { level, code });

// ---------- testo comune ----------

/** Spezza il valore nelle stringhe di un TXT: al massimo 255 ottetti ciascuna, senza tagliare un carattere. */
export function splitStrings(value: string, max = 255): string[] {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const c of value) {
    const n = encoder.encode(c).length;
    if (size + n > max) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += c;
    size += n;
  }
  if (current) out.push(current);
  return out;
}

/** Riga da file di zona, con le stringhe fra virgolette. */
export function zoneLine(name: string, value: string): string {
  const quoted = splitStrings(value).map((s) => `"${s.replace(/[\\"]/g, '\\$&')}"`);
  const host = name === '@' ? name : name + '.';
  return quoted.length === 1 ? `${host} IN TXT ${quoted[0]}` : `${host} IN TXT (\n  ${quoted.join('\n  ')}\n)`;
}

/**
 * Ricava i record dal testo incollato: valore nudo, stringhe fra virgolette (anche su più righe fra parentesi)
 * o riga di un file di zona. Le stringhe di uno stesso record si concatenano senza spazi.
 */
export function extractRecords(input: string): string[] {
  const text = input.slice(0, MAX_INPUT);
  const records: string[] = [];
  if (text.includes('"')) {
    let parts = '';
    let found = false;
    let depth = 0;
    const flush = () => {
      if (found) records.push(parts.trim());
      parts = '';
      found = false;
    };
    const token = /"((?:\\.|[^"\\])*)"|;[^\n]*|[()\n]/g;
    for (const m of text.matchAll(token)) {
      if (m[1] !== undefined) {
        parts += m[1].replace(/\\(.)/g, '$1');
        found = true;
      } else if (m[0] === '(') depth++;
      else if (m[0] === ')') depth = Math.max(0, depth - 1);
      else if (m[0] === '\n' && depth === 0) flush();
    }
    flush();
  } else {
    for (const raw of text.split('\n')) {
      const line = raw.trim().replace(/^\S+\s+(?:\d+\s+)?(?:IN\s+)?TXT\s+/i, '');
      if (!line) continue;
      if (records.length && !/^v\s*=/i.test(line)) records[records.length - 1] += ' ' + line;
      else records.push(line);
    }
  }
  return records.filter((r) => r !== '');
}

/** Nome di dominio: etichette di lettere, cifre, trattino (e `_` iniziale), punto finale facoltativo. */
export function cleanDomain(input: string): string | null {
  const s = input.trim().replace(/\.$/, '').toLowerCase();
  if (!s || s.length > 253) return null;
  const labels = s.split('.');
  // l'ultima etichetta solo numerica sarebbe un indirizzo, non un nome
  if (labels.length < 2 || /^\d+$/.test(labels[labels.length - 1])) return null;
  return labels.every((l) => /^(?=.{1,63}$)_?[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(l)) ? s : null;
}

// ---------- SPF ----------

/** domain-spec di RFC 7208 §7.1: macro ben formate e ultima etichetta che non sia solo numerica. */
export function validDomainSpec(spec: string): boolean {
  if (!/^[\x21-\x7e]+$/.test(spec)) return false;
  const rest = spec.replace(/%%|%_|%-|%\{[slodiphcrtv]\d*r?[.\-+,/_=]*\}/gi, '\u0001');
  if (rest.includes('%')) return false;
  if (rest.endsWith('\u0001')) return true;
  const labels = rest.replace(/\.$/, '').split('.');
  const top = labels[labels.length - 1];
  return labels.length > 1 && /^(?=.*[a-z-])[a-z0-9]([a-z0-9-]*[a-z0-9])?$/i.test(top);
}

function cidrOk(text: string | undefined, max: number): boolean {
  return text === undefined || (/^(0|[1-9]\d{0,2})$/.test(text) && Number(text) <= max);
}

function parseNetwork(arg: string, version: 4 | 6): { len: number } | null {
  const [address, length, extra] = arg.split('/');
  const max = version === 4 ? 32 : 128;
  if (extra !== undefined || !cidrOk(length, max)) return null;
  const ok = version === 4 ? parseIpv4(address) !== null : parseIpv6(address) !== null;
  return ok && address === address.trim() ? { len: length === undefined ? max : Number(length) } : null;
}

export interface SpfCheck {
  record: string;
  lookups: number;
  issues: Issue[];
}

export function checkSpf(records: readonly string[]): SpfCheck {
  const spf = records.filter((r) => /^v=spf1( |$)/i.test(r));
  if (!spf.length) return { record: '', lookups: 0, issues: [issue('error', 'spf.noRecord')] };
  const record = spf[0];
  const issues: Issue[] = [];
  if (spf.length > 1) issues.push(issue('error', 'spf.multiple', { n: spf.length }));
  if (!/^[\x20-\x7e]*$/.test(record)) issues.push(issue('error', 'spf.chars'));

  let lookups = 0;
  let all: string | null = null;
  let redirect = false;
  let hasExp = false;
  let afterAll = 0;
  let nested = false;
  for (const term of record.slice(6).split(' ').filter(Boolean)) {
    const modifier = /^([a-z][a-z0-9_.-]*)=(.*)$/i.exec(term);
    if (modifier) {
      const name = modifier[1].toLowerCase();
      if (name !== 'redirect' && name !== 'exp') {
        issues.push(issue('info', 'spf.modifier', { term }));
        continue;
      }
      if (name === 'redirect' ? redirect : hasExp) issues.push(issue('error', 'spf.duplicate', { term: name }));
      if (!validDomainSpec(modifier[2])) issues.push(issue('error', 'spf.domain', { term }));
      if (name === 'redirect') redirect = true;
      else hasExp = true;
      continue;
    }
    const m = /^([+\-~?])?(all|include|a|mx|ptr|ip4|ip6|exists)([:/].*)?$/i.exec(term);
    if (!m) {
      issues.push(issue('error', 'spf.unknown', { term }));
      continue;
    }
    const qualifier = m[1] ?? '+';
    const name = m[2].toLowerCase();
    const arg = m[3] ?? '';
    let ok = true;
    if (name === 'all') ok = arg === '';
    else if (name === 'include' || name === 'exists') ok = arg.startsWith(':') && validDomainSpec(arg.slice(1));
    else if (name === 'ptr') ok = arg === '' || (arg.startsWith(':') && validDomainSpec(arg.slice(1)));
    else if (name === 'a' || name === 'mx') {
      const parts = /^(?::(.*?))?(?:\/(\d+))?(?:\/\/(\d+))?$/.exec(arg);
      ok = !!parts && (parts[1] === undefined || validDomainSpec(parts[1])) && cidrOk(parts[2], 32) && cidrOk(parts[3], 128);
    } else {
      const net = arg.startsWith(':') ? parseNetwork(arg.slice(1), name === 'ip4' ? 4 : 6) : null;
      ok = net !== null;
      if (net?.len === 0 && qualifier === '+') issues.push(issue('error', 'spf.everyone', { term }));
    }
    if (!ok) {
      issues.push(issue('error', 'spf.syntax', { term }));
      continue;
    }
    if (all !== null) {
      afterAll++;
      continue;
    }
    if (name === 'all') all = qualifier;
    else if (name !== 'ip4' && name !== 'ip6') lookups++;
    if (name === 'ptr') issues.push(issue('warn', 'spf.ptr'));
    if (name === 'include') nested = true;
  }

  if (redirect) {
    if (all === null) {
      lookups++;
      nested = true;
    } else issues.push(issue('warn', 'spf.redirectIgnored'));
  }
  if (afterAll) issues.push(issue('warn', 'spf.afterAll'));
  if (all === '+') issues.push(issue('error', 'spf.plusAll'));
  else if (all === '?') issues.push(issue('warn', 'spf.neutralAll'));
  else if (all === null && !redirect) issues.push(issue('warn', 'spf.noAll'));
  if (lookups > SPF_MAX_LOOKUPS) issues.push(issue('error', 'spf.lookups', { n: lookups }));
  if (nested) issues.push(issue('info', 'spf.nested'));
  if (record.length > SPF_RECOMMENDED_LENGTH) issues.push(issue('warn', 'spf.long', { n: record.length }));
  return { record, lookups, issues };
}

export interface SpfInput {
  mx: boolean;
  a: boolean;
  ip4: string;
  ip6: string;
  include: string;
  all: '-all' | '~all' | '?all';
}

const list = (text: string) => text.split(/[\s,;]+/).filter(Boolean);

export function buildSpf(input: SpfInput): { record: string; errors: Issue[] } {
  const errors: Issue[] = [];
  const terms = ['v=spf1'];
  if (input.mx) terms.push('mx');
  if (input.a) terms.push('a');
  for (const version of [4, 6] as const) {
    for (const value of list(version === 4 ? input.ip4 : input.ip6)) {
      const address = value.replace(/^ip[46]:/i, '');
      if (parseNetwork(address, version)) terms.push(`ip${version}:${address}`);
      else errors.push(issue('error', `spf.ip${version}`, { value }));
    }
  }
  for (const value of list(input.include)) {
    const domain = cleanDomain(value.replace(/^include:/i, ''));
    if (domain) terms.push('include:' + domain);
    else errors.push(issue('error', 'spf.include', { value }));
  }
  terms.push(input.all);
  return { record: terms.join(' '), errors };
}

// ---------- DKIM ----------

export type KeyError = 'empty' | 'private' | 'certificate' | 'ssh' | 'base64' | 'der' | 'long';
export interface PublicKey {
  type: 'rsa' | 'ed25519';
  /** Valore del tag p=. */
  p: string;
  bits: number;
  /** Struttura RSAPublicKey (PKCS#1) invece della più comune SubjectPublicKeyInfo. */
  pkcs1: boolean;
}

interface Der {
  tag: number;
  body: Uint8Array;
}

/** Elementi DER consecutivi; null se le lunghezze non tornano. */
function derItems(bytes: Uint8Array): Der[] | null {
  const items: Der[] = [];
  let i = 0;
  while (i < bytes.length) {
    const tag = bytes[i++];
    let length = bytes[i++];
    if (length === undefined) return null;
    if (length & 0x80) {
      const n = length & 0x7f;
      if (n === 0 || n > 3 || i + n > bytes.length) return null;
      length = 0;
      for (let k = 0; k < n; k++) length = length * 256 + bytes[i++];
    }
    if (i + length > bytes.length) return null;
    items.push({ tag, body: bytes.subarray(i, i + length) });
    i += length;
  }
  return items;
}

const single = (bytes: Uint8Array, tag: number): Uint8Array | null => {
  const items = derItems(bytes);
  return items?.length === 1 && items[0].tag === tag ? items[0].body : null;
};

const RSA_OID = '2a864886f70d010101';
const ED25519_PREFIX = '302a300506032b6570032100';
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

function integerBits(n: Uint8Array): number {
  let i = 0;
  while (i < n.length && n[i] === 0) i++;
  return i === n.length ? 0 : (n.length - i - 1) * 8 + n[i].toString(2).length;
}

export function parsePublicKey(input: string): PublicKey | { error: KeyError } {
  const text = input.trim();
  if (!text) return { error: 'empty' };
  if (text.length > MAX_KEY) return { error: /PRIVATE KEY/.test(text) ? 'private' : 'long' };
  if (/PRIVATE KEY/.test(text)) return { error: 'private' };
  if (/CERTIFICATE/.test(text)) return { error: 'certificate' };
  if (/^(ssh-|ecdsa-)/.test(text)) return { error: 'ssh' };
  const b64 = text.replace(/-----(BEGIN|END)[^-]*-----/g, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) return { error: 'base64' };
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  if (bytes.length === 32) return { type: 'ed25519', p: b64, bits: 256, pkcs1: false };
  if (bytes.length === 44 && hex(bytes.subarray(0, 12)) === ED25519_PREFIX) {
    return { type: 'ed25519', p: btoa(String.fromCharCode(...bytes.subarray(12))), bits: 256, pkcs1: false };
  }
  const outer = single(bytes, 0x30);
  const parts = outer && derItems(outer);
  if (!parts || parts.length < 2) return { error: 'der' };
  // le chiavi private (PKCS#1 e PKCS#8) iniziano con la versione 0
  if (parts[0].tag === 0x02 && parts[0].body.length === 1 && parts[0].body[0] === 0) return { error: 'private' };
  const rsa = (numbers: Der[], pkcs1: boolean): PublicKey | { error: KeyError } =>
    numbers.length === 2 && numbers.every((x) => x.tag === 0x02) ? { type: 'rsa', p: b64, bits: integerBits(numbers[0].body), pkcs1 } : { error: 'der' };
  if (parts[0].tag === 0x02) return rsa(parts, true);
  const algorithm = parts[0].tag === 0x30 ? derItems(parts[0].body) : null;
  if (parts.length !== 2 || parts[1].tag !== 0x03 || !algorithm || algorithm[0]?.tag !== 0x06 || hex(algorithm[0].body) !== RSA_OID) return { error: 'der' };
  const inner = single(parts[1].body.subarray(1), 0x30);
  const numbers = inner && derItems(inner);
  return numbers ? rsa(numbers, false) : { error: 'der' };
}

function keyIssues(key: PublicKey): Issue[] {
  if (key.type !== 'rsa') return [];
  const out: Issue[] = [];
  if (key.bits < 1024) out.push(issue('error', 'dkim.tooShort', { bits: key.bits }));
  else if (key.bits < 2048) out.push(issue('warn', 'dkim.short', { bits: key.bits }));
  if (key.pkcs1) out.push(issue('info', 'dkim.pkcs1'));
  return out;
}

export interface DkimInput {
  selector: string;
  domain: string;
  key: string;
  testing: boolean;
  strict: boolean;
}

export interface Built {
  name: string;
  value: string;
  issues: Issue[];
}

export function buildDkim(input: DkimInput): Built {
  const issues: Issue[] = [];
  const domain = cleanDomain(input.domain);
  const selector = input.selector.trim().replace(/\.$/, '').toLowerCase();
  if (!domain) issues.push(issue('error', 'domain'));
  if (!selector.split('.').every((l) => /^(?=.{1,63}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(l))) issues.push(issue('error', 'dkim.selector'));
  const key = parsePublicKey(input.key);
  if ('error' in key) issues.push(issue(key.error === 'empty' ? 'info' : 'error', 'key.' + key.error));
  if (issues.some((i) => i.level === 'error') || 'error' in key) return { name: '', value: '', issues };
  issues.push(...keyIssues(key));
  if (issues.some((i) => i.level === 'error')) return { name: '', value: '', issues };
  const flags = [input.testing ? 'y' : '', input.strict ? 's' : ''].filter(Boolean).join(':');
  const value = `v=DKIM1; k=${key.type}; ${flags ? `t=${flags}; ` : ''}p=${key.p}`;
  return { name: `${selector}._domainkey.${domain}`, value, issues };
}

/** Lista `tag=valore` separata da `;` (RFC 6376 §3.2). `syntax` è true se un pezzo non è un tag. */
export function parseTags(record: string): { tags: [string, string][]; syntax: boolean } {
  const pieces = record.split(';');
  if (pieces.length > 1 && !pieces[pieces.length - 1].trim()) pieces.pop();
  const tags: [string, string][] = [];
  let syntax = false;
  for (const piece of pieces) {
    const m = /^\s*([A-Za-z][A-Za-z0-9_]*)\s*=([\s\S]*)$/.exec(piece);
    if (m) tags.push([m[1], m[2].trim()]);
    else syntax = true;
  }
  return { tags, syntax };
}

export interface Checked {
  record: string;
  issues: Issue[];
}

export function checkDkim(records: readonly string[]): Checked {
  const record = records[0];
  if (record === undefined) return { record: '', issues: [issue('error', 'dkim.noRecord')] };
  const issues: Issue[] = [];
  if (records.length > 1) issues.push(issue('warn', 'dkim.multiple', { n: records.length }));
  const { tags, syntax } = parseTags(record);
  if (syntax) issues.push(issue('error', 'tags.syntax'));
  const map = new Map<string, string>();
  for (const [name, value] of tags) {
    if (map.has(name)) issues.push(issue('error', 'tags.duplicate', { tag: name }));
    map.set(name, value);
    if (!['v', 'h', 'k', 'n', 'p', 's', 't'].includes(name)) issues.push(issue('info', 'tags.unknown', { tag: name }));
  }
  const version = map.get('v');
  if (version === undefined) issues.push(issue('info', 'dkim.noVersion'));
  else if (version !== 'DKIM1' || tags[0][0] !== 'v') issues.push(issue('error', 'dkim.version'));
  const type = map.get('k') ?? 'rsa';
  const p = map.get('p')?.replace(/\s+/g, '');
  if (p === undefined) issues.push(issue('error', 'dkim.noKey'));
  else if (p === '') issues.push(issue('warn', 'dkim.revoked'));
  else if (type !== 'rsa' && type !== 'ed25519') issues.push(issue('warn', 'dkim.keyType', { type }));
  else {
    const key = parsePublicKey(p);
    if ('error' in key) issues.push(issue('error', 'key.' + key.error));
    else if (key.type !== type) issues.push(issue('error', 'dkim.mismatch', { type }));
    // RFC 8463: per Ed25519 nel record vanno i soli 32 byte, non la struttura completa
    else if (type === 'ed25519' && key.p !== p) issues.push(issue('error', 'dkim.ed25519Raw'));
    else issues.push(...keyIssues(key));
  }
  const colon = (tag: string) => map.get(tag)?.split(':').map((x) => x.trim());
  if (colon('t')?.includes('y')) issues.push(issue('warn', 'dkim.testing'));
  const hashes = colon('h');
  if (hashes && !hashes.includes('sha256')) issues.push(issue('error', 'dkim.hash'));
  const services = colon('s');
  if (services && !services.includes('*') && !services.includes('email')) issues.push(issue('warn', 'dkim.service'));
  return { record, issues };
}

// ---------- DMARC ----------

export const POLICIES = ['none', 'quarantine', 'reject'] as const;
export type Policy = (typeof POLICIES)[number];
export type Alignment = 'r' | 's';

/** Indirizzo `mailto:` di rapporto, con il limite di dimensione facoltativo `!10m`; restituisce il dominio. */
function reportDomain(uri: string): string | null {
  const m = /^mailto:([A-Za-z0-9.#$%&'*+/=?^_`{|}~-]+)@([^@!,;]+)(![0-9]+[kmgt]?)?$/i.exec(uri);
  return m ? cleanDomain(m[2]) : null;
}

export interface ExternalRecord {
  name: string;
  value: string;
}

export interface DmarcCheck extends Checked {
  /** Record che il destinatario esterno dei rapporti deve pubblicare (RFC 7489 §7.1). */
  external: ExternalRecord[];
}

export function checkDmarc(records: readonly string[], domainInput = ''): DmarcCheck {
  const found = records.filter((r) => /^v\s*=\s*DMARC1\s*(;|$)/.test(r));
  if (!found.length) return { record: '', external: [], issues: [issue('error', 'dmarc.noRecord')] };
  const record = found[0];
  const issues: Issue[] = [];
  if (found.length > 1) issues.push(issue('error', 'dmarc.multiple', { n: found.length }));
  const { tags, syntax } = parseTags(record);
  if (syntax) issues.push(issue('warn', 'tags.syntax'));
  const map = new Map<string, string>();
  for (const [raw, value] of tags) {
    const name = raw.toLowerCase();
    if (map.has(name)) issues.push(issue('warn', 'tags.duplicate', { tag: name }));
    else map.set(name, value);
    if (!['v', 'p', 'sp', 'rua', 'ruf', 'adkim', 'aspf', 'pct', 'fo', 'rf', 'ri'].includes(name)) issues.push(issue('info', 'tags.unknown', { tag: name }));
  }

  const destinations = new Set<string>();
  let validRua = false;
  for (const tag of ['rua', 'ruf']) {
    const value = map.get(tag);
    if (value === undefined) continue;
    for (const uri of value.split(',').map((u) => u.trim())) {
      const domain = reportDomain(uri);
      if (domain) {
        destinations.add(domain);
        if (tag === 'rua') validRua = true;
      } else issues.push(issue('warn', 'dmarc.uri', { tag, uri }));
    }
  }

  const isPolicy = (v: string) => (POLICIES as readonly string[]).includes(v.toLowerCase());
  const p = map.get('p');
  const sp = map.get('sp');
  if (p === undefined || !isPolicy(p) || (sp !== undefined && !isPolicy(sp))) {
    issues.push(validRua ? issue('warn', 'dmarc.policyFallback') : issue('error', 'dmarc.policy'));
  } else {
    if (tags[1]?.[0].toLowerCase() !== 'p') issues.push(issue('warn', 'dmarc.order'));
    if (p.toLowerCase() === 'none') issues.push(issue('info', 'dmarc.monitor'));
  }
  const allowed: [string, RegExp][] = [
    ['adkim', /^[rs]$/i],
    ['aspf', /^[rs]$/i],
    ['pct', /^(100|\d{1,2})$/],
    ['ri', /^\d{1,10}$/],
    ['fo', /^[01ds](\s*:\s*[01ds])*$/i],
  ];
  for (const [tag, pattern] of allowed) {
    const value = map.get(tag);
    if (value !== undefined && !pattern.test(value)) issues.push(issue('warn', 'dmarc.value', { tag, value }));
  }
  const pct = map.get('pct');
  if (pct !== undefined && /^\d{1,2}$/.test(pct)) issues.push(issue('warn', 'dmarc.pct', { n: Number(pct) }));
  if (!map.has('rua')) issues.push(issue('warn', 'dmarc.noRua'));

  const domain = cleanDomain(domainInput);
  const external: ExternalRecord[] = [];
  if (domain) {
    for (const dest of destinations) {
      const same = dest === domain || dest.endsWith('.' + domain) || domain.endsWith('.' + dest);
      if (!same) external.push({ name: `${domain}._report._dmarc.${dest}`, value: 'v=DMARC1' });
    }
    if (external.length) issues.push(issue('info', 'dmarc.external'));
  }
  return { record, issues, external };
}

export interface DmarcInput {
  domain: string;
  p: Policy;
  sp: Policy | '';
  rua: string;
  ruf: string;
  adkim: Alignment;
  aspf: Alignment;
}

export function buildDmarc(input: DmarcInput): Built & { external: ExternalRecord[] } {
  const issues: Issue[] = [];
  const domain = cleanDomain(input.domain);
  if (!domain) issues.push(issue('error', 'domain'));
  const uris = (text: string) =>
    list(text).map((value) => {
      const uri = /^mailto:/i.test(value) ? value : 'mailto:' + value;
      if (!reportDomain(uri)) issues.push(issue('error', 'dmarc.email', { value }));
      return uri;
    });
  const rua = uris(input.rua);
  const ruf = uris(input.ruf);
  if (issues.length) return { name: '', value: '', issues, external: [] };
  const tags = ['v=DMARC1', 'p=' + input.p];
  if (input.sp) tags.push('sp=' + input.sp);
  if (input.adkim === 's') tags.push('adkim=s');
  if (input.aspf === 's') tags.push('aspf=s');
  if (rua.length) tags.push('rua=' + rua.join(','));
  if (ruf.length) tags.push('ruf=' + ruf.join(','));
  const value = tags.join('; ');
  const checked = checkDmarc([value], domain!);
  return { name: '_dmarc.' + domain, value, issues: checked.issues, external: checked.external };
}
