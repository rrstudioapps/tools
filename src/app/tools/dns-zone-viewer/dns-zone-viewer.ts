// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Lettura di un file di zona (RFC 1035 §5, $TTL di RFC 2308) e controlli sui record. Logica pura.
import { toCsv } from '../priority-matrix/priority-matrix';
import { parseIpv4, parseIpv6 } from '../subnet-calculator/subnet';

export const MAX_BYTES = 1_000_000;
export const MAX_RECORDS = 5000;
export const MAX_ISSUES = 300;

export type Level = 'error' | 'warn';
export interface Issue {
  level: Level;
  code: string;
  line?: number;
  params?: Record<string, string | number>;
}

export interface ZoneRecord {
  line: number;
  name: string;
  ttl: number | null;
  class: string;
  type: string;
  /** Dati del record con i nomi relativi completati. */
  data: string;
  /** Testo unito e senza virgolette (solo TXT e SPF). */
  text?: string;
}

export interface Zone {
  records: ZoneRecord[];
  issues: Issue[];
  /** Nome della zona: quello del record SOA, altrimenti la prima origine nota. */
  apex: string;
}

interface Token {
  value: string;
  quoted: boolean;
}
interface Entry {
  line: number;
  blankOwner: boolean;
  tokens: Token[];
}

type Report = (level: Level, code: string, line?: number, params?: Issue['params']) => void;

/** Divide il file in voci: le parentesi uniscono più righe, `;` apre un commento fuori dalle virgolette. */
function tokenize(text: string, report: Report): Entry[] {
  const entries: Entry[] = [];
  let line = 1;
  let depth = 0;
  let entry: Entry = { line, blankOwner: /^[ \t]/.test(text), tokens: [] };
  let word = '';
  const endWord = () => {
    if (word) entry.tokens.push({ value: word, quoted: false });
    word = '';
  };
  const endEntry = (next: number) => {
    endWord();
    if (entry.tokens.length) entries.push(entry);
    entry = { line, blankOwner: text[next] === ' ' || text[next] === '\t', tokens: [] };
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && i + 1 < text.length && text[i + 1] !== '\n') {
      word += c + text[++i];
    } else if (c === '"') {
      endWord();
      let value = '';
      let j = i + 1;
      for (; j < text.length && text[j] !== '"' && text[j] !== '\n'; j++) {
        value += text[j];
        if (text[j] === '\\' && j + 1 < text.length && text[j + 1] !== '\n') value += text[++j];
      }
      if (text[j] !== '"') {
        report('error', 'quote', line);
        j--;
      }
      entry.tokens.push({ value, quoted: true });
      i = j;
    } else if (c === ';') {
      endWord();
      while (i + 1 < text.length && text[i + 1] !== '\n') i++;
    } else if (c === '(') {
      endWord();
      depth++;
    } else if (c === ')') {
      endWord();
      if (depth === 0) report('error', 'paren', line);
      else depth--;
    } else if (c === '\n') {
      line++;
      if (depth === 0) endEntry(i + 1);
      else endWord();
    } else if (c === ' ' || c === '\t' || c === '\r') {
      endWord();
    } else word += c;
  }
  if (depth > 0) report('error', 'parenOpen', entry.line);
  endEntry(text.length);
  return entries;
}

/** Durata come in BIND: secondi oppure `1w2d3h4m5s`. */
export function parseTtl(value: string): number | null {
  if (!/^(\d+|(\d+[smhdw])+)$/i.test(value)) return null;
  const units: Record<string, number> = { '': 1, s: 1, m: 60, h: 3600, d: 86400, w: 604800 };
  let total = 0;
  for (const [, n, unit] of value.matchAll(/(\d+)([smhdw]?)/gi)) total += Number(n) * units[unit.toLowerCase()];
  return total <= 0xffffffff ? total : null;
}

function isAbsolute(name: string): boolean {
  if (!name.endsWith('.')) return false;
  // il punto è di escape se preceduto da un numero dispari di barre rovesciate
  let slashes = 0;
  while (name[name.length - 2 - slashes] === '\\') slashes++;
  return slashes % 2 === 0;
}

/** Completa un nome relativo con l'origine corrente. */
export function resolveName(name: string, origin: string): string {
  if (name === '@') return origin || '@';
  if (isAbsolute(name) || !origin) return name;
  return origin === '.' ? name + '.' : `${name}.${origin}`;
}

/** Ottetti di una stringa del file, con `\X` e `\DDD` interpretati. */
export function unescapeBytes(value: string): number[] {
  const encoder = new TextEncoder();
  const out: number[] = [];
  for (const [part, digits, char] of value.matchAll(/\\(\d{3})|\\(.)|[^\\]+|\\/gu)) {
    if (digits !== undefined) out.push(Number(digits) & 255);
    else for (const b of encoder.encode(char ?? part)) out.push(b);
  }
  return out;
}

const TYPES = new Set(
  'A AAAA AFSDB APL CAA CDNSKEY CDS CERT CNAME CSYNC DHCID DLV DNAME DNSKEY DS EUI48 EUI64 HINFO HIP HTTPS IPSECKEY KEY KX LOC MB MG MINFO MR MX NAPTR NS NSEC NSEC3 NSEC3PARAM OPENPGPKEY PTR RP RRSIG SIG SMIMEA SOA SPF SRV SSHFP SVCB TA TKEY TLSA TSIG TXT URI WKS ZONEMD'.split(' '),
);
/** Posizione dei nomi di dominio nei dati dei record più comuni. */
const NAME_FIELDS: Record<string, number[]> = { NS: [0], CNAME: [0], PTR: [0], DNAME: [0], MX: [1], SRV: [3], SOA: [0, 1], NSEC: [0], KX: [1], AFSDB: [1], RP: [0, 1] };
const FIELD_COUNT: Record<string, number> = { A: 1, AAAA: 1, NS: 1, CNAME: 1, PTR: 1, DNAME: 1, MX: 2, SOA: 7, SRV: 4, CAA: 3 };
const COMMON_TLDS = new Set('com org net edu gov it eu de fr es uk ch io info dev app'.split(' '));

interface Parsed extends ZoneRecord {
  fields: string[];
  /** Dati come scritti nel file, prima di completare i nomi. */
  raw: string[];
}

export function parseZone(input: string, originInput = ''): Zone {
  const issues: Issue[] = [];
  const report: Report = (level, code, line, params) => {
    if (issues.length < MAX_ISSUES) issues.push({ level, code, line, params });
  };
  if (input.length > MAX_BYTES) return { records: [], issues: [{ level: 'error', code: 'tooBig' }], apex: '' };

  let origin = originInput.trim();
  if (origin && !isAbsolute(origin)) origin += '.';
  let firstOrigin = origin;
  let defaultTtl: number | null = null;
  let lastTtl: number | null = null;
  let lastClass = 'IN';
  let owner: string | null = null;
  let noOriginReported = false;
  let noTtlReported = false;
  const records: Parsed[] = [];

  /** Segnala il punto finale probabilmente dimenticato. */
  const checkDot = (name: string, line: number, target: boolean) => {
    if (name === '@' || isAbsolute(name)) return;
    if (!origin) {
      if (!noOriginReported) report('warn', 'noOrigin', line);
      noOriginReported = true;
      return;
    }
    const lower = name.toLowerCase();
    const bare = origin.slice(0, -1).toLowerCase();
    const labels = lower.split('.');
    if (bare && (lower === bare || lower.endsWith('.' + bare))) report('warn', 'dot', line, { name, result: resolveName(name, origin) });
    else if (target && labels.length > 1 && COMMON_TLDS.has(labels[labels.length - 1])) report('warn', 'dotMaybe', line, { name, result: resolveName(name, origin) });
  };

  for (const { line, blankOwner, tokens } of tokenize(input.replace(/^\uFEFF/, ''), report)) {
    const first = tokens[0];
    if (!blankOwner && !first.quoted && first.value.startsWith('$')) {
      const directive = first.value.toUpperCase();
      const arg = tokens[1]?.value;
      if (directive === '$ORIGIN' && arg) {
        origin = resolveName(arg, origin);
        if (!isAbsolute(origin)) {
          report('warn', 'originRelative', line);
          origin += '.';
        }
        firstOrigin ||= origin;
      } else if (directive === '$TTL' && arg && parseTtl(arg) !== null) defaultTtl = parseTtl(arg);
      else if (directive === '$INCLUDE' || directive === '$GENERATE') report('warn', 'notFollowed', line, { directive });
      else report('error', 'directive', line, { directive });
      continue;
    }

    let i = 0;
    if (!blankOwner) {
      checkDot(first.value, line, false);
      owner = resolveName(first.value, origin);
      i = 1;
    }
    let ttl: number | null = null;
    let recordClass = '';
    for (; i < tokens.length; i++) {
      const value = tokens[i].value;
      if (ttl === null && parseTtl(value) !== null) ttl = parseTtl(value);
      else if (!recordClass && /^(IN|CH|HS|CS|CLASS\d+)$/i.test(value)) recordClass = value.toUpperCase();
      else break;
    }
    const type = tokens[i]?.value.toUpperCase() ?? '';
    if (owner === null) {
      report('error', 'noOwner', line);
      continue;
    }
    if (!/^[A-Z][A-Z0-9-]*$/.test(type) || tokens[i].quoted) {
      report('error', 'noType', line);
      continue;
    }
    if (!TYPES.has(type) && !/^TYPE\d+$/.test(type)) report('warn', 'unknownType', line, { type });
    const rdata = tokens.slice(i + 1);
    const wanted = FIELD_COUNT[type];
    if (!rdata.length || (wanted !== undefined && rdata.length !== wanted)) {
      report('error', 'fields', line, { type, n: wanted ?? 1 });
      continue;
    }
    if (records.length >= MAX_RECORDS) {
      report('error', 'tooMany', line, { max: MAX_RECORDS });
      break;
    }

    if (ttl !== null) lastTtl = ttl;
    const effective = ttl ?? defaultTtl ?? lastTtl;
    if (effective === null && !noTtlReported) {
      report('warn', 'noTtl', line);
      noTtlReported = true;
    }
    lastClass = recordClass || lastClass;

    const fields = rdata.map((t, k) => {
      if (!NAME_FIELDS[type]?.includes(k)) return t.quoted ? `"${t.value}"` : t.value;
      checkDot(t.value, line, true);
      return resolveName(t.value, origin);
    });
    const record: Parsed = {
      line, name: owner, ttl: effective, class: lastClass, type, data: fields.join(' '), fields, raw: rdata.map((t) => t.value),
    };
    if (type === 'TXT' || type === 'SPF') {
      const strings = rdata.map((t) => unescapeBytes(t.value));
      if (strings.some((s) => s.length > 255)) report('error', 'txtLong', line);
      record.text = new TextDecoder().decode(new Uint8Array(strings.flat()));
      record.data = rdata.map((t) => `"${t.value}"`).join(' ');
    }
    records.push(record);
  }

  const soa = records.find((r) => r.type === 'SOA');
  const apex = soa?.name ?? firstOrigin;
  checkRecords(records, apex, report);
  if (!records.length && !issues.length) report('warn', 'empty');
  return {
    records: records.map(({ fields: _fields, raw: _raw, ...r }) => r),
    issues,
    apex,
  };
}

function checkRecords(records: readonly Parsed[], apex: string, report: Report): void {
  if (!records.length) return;
  const zone = apex.toLowerCase();
  const byName = new Map<string, Parsed[]>();
  for (const r of records) {
    const key = r.name.toLowerCase();
    const group = byName.get(key);
    if (group) group.push(r);
    else byName.set(key, [r]);
  }
  const isCname = (name: string) => !!byName.get(name.toLowerCase())?.some((r) => r.type === 'CNAME');

  const soas = records.filter((r) => r.type === 'SOA');
  if (!soas.length) report('warn', 'noSoa');
  else {
    if (soas.length > 1) report('error', 'soaMultiple', soas[1].line);
    if (records[0] !== soas[0]) report('warn', 'soaFirst', soas[0].line);
    const [, , serial, refresh, retry, expire, minimum] = soas[0].raw;
    const times = [refresh, retry, expire, minimum].map(parseTtl);
    if (!/^\d+$/.test(serial) || Number(serial) > 0xffffffff || times.includes(null)) report('error', 'soaNumber', soas[0].line);
    else {
      if (times[1]! >= times[0]!) report('warn', 'soaRetry', soas[0].line);
      if (times[2]! <= times[0]!) report('warn', 'soaExpire', soas[0].line);
    }
    if (!byName.get(zone)?.some((r) => r.type === 'NS')) report('warn', 'noNs', soas[0].line);
  }

  for (const [key, group] of byName) {
    const cnames = group.filter((r) => r.type === 'CNAME');
    if (!cnames.length) continue;
    const { line, name } = cnames[0];
    if (cnames.length > 1) report('error', 'cnameMultiple', cnames[1].line, { name });
    if (key === zone) report('error', 'cnameApex', line, { name });
    else if (group.some((r) => !['CNAME', 'RRSIG', 'NSEC', 'KEY'].includes(r.type))) report('error', 'cnameOther', line, { name });
  }

  const seen = new Set<string>();
  const ttls = new Map<string, number | null>();
  const mixed = new Set<string>();
  for (const r of records) {
    const { line, type, name } = r;
    const lower = name.toLowerCase();
    if (zone.endsWith('.') && zone !== '.' && lower.endsWith('.') && lower !== zone && !lower.endsWith('.' + zone)) report('warn', 'outside', line, { name });
    if (type === 'A' && parseIpv4(r.fields[0]) === null) report('error', 'ipv4', line, { value: r.fields[0] });
    if (type === 'AAAA' && parseIpv6(r.fields[0]) === null) report('error', 'ipv6', line, { value: r.fields[0] });
    const numbers = type === 'MX' ? r.fields.slice(0, 1) : type === 'SRV' ? r.fields.slice(0, 3) : [];
    if (numbers.some((n) => !/^\d+$/.test(n) || Number(n) > 65535)) report('error', 'number', line, { type });
    if (type === 'NS' || type === 'MX' || type === 'SRV') {
      const k = NAME_FIELDS[type][0];
      const bare = r.raw[k].replace(/\.$/, '');
      if (parseIpv4(bare) !== null || (bare.includes(':') && parseIpv6(bare) !== null)) report('error', 'targetIp', line, { type, value: r.raw[k] });
      else if (isCname(r.fields[k])) report('error', 'targetCname', line, { type, name: r.fields[k] });
    }
    const set = `${lower} ${r.class} ${type}`;
    const value = NAME_FIELDS[type] ? r.data.toLowerCase() : r.data;
    if (seen.has(`${set} ${value}`)) report('warn', 'duplicate', line, { name, type });
    seen.add(`${set} ${value}`);
    if (type !== 'RRSIG') {
      if (!ttls.has(set)) ttls.set(set, r.ttl);
      else if (ttls.get(set) !== r.ttl && !mixed.has(set)) {
        report('warn', 'ttlMixed', line, { name, type });
        mixed.add(set);
      }
    }
  }
}

const TYPE_ORDER = ['SOA', 'NS', 'A', 'AAAA', 'CNAME', 'MX', 'TXT', 'SRV', 'CAA', 'PTR'];

export interface Group {
  type: string;
  records: ZoneRecord[];
}

/** Record raggruppati per tipo, nell'ordine consueto. */
export function groupByType(records: readonly ZoneRecord[]): Group[] {
  const groups = new Map<string, ZoneRecord[]>();
  for (const r of records) {
    const g = groups.get(r.type);
    if (g) g.push(r);
    else groups.set(r.type, [r]);
  }
  const rank = (t: string) => {
    const i = TYPE_ORDER.indexOf(t);
    return i < 0 ? TYPE_ORDER.length : i;
  };
  return [...groups].map(([type, list]) => ({ type, records: list })).sort((a, b) => rank(a.type) - rank(b.type) || a.type.localeCompare(b.type));
}

export function zoneToCsv(records: readonly ZoneRecord[]): string {
  return toCsv([['name', 'ttl', 'class', 'type', 'data'], ...records.map((r) => [r.name, r.ttl === null ? '' : String(r.ttl), r.class, r.type, r.data])], ',');
}

export function zoneToJson(records: readonly ZoneRecord[]): string {
  return JSON.stringify(records.map(({ line: _line, ...r }) => r), null, 2) + '\n';
}

export const SAMPLE_ZONE = `$ORIGIN example.com.
$TTL 1h
@       IN SOA  ns1 hostmaster (
                2026122401 ; serial
                7200       ; refresh
                900        ; retry
                1209600    ; expire
                3600 )     ; minimum
        IN NS   ns1
        IN NS   ns2.example.org.
        IN MX   10 mail
        IN TXT  "v=spf1 mx -all"
ns1     IN A    192.0.2.1
mail    IN A    192.0.2.25
        IN AAAA 2001:db8::25
www 300 IN CNAME @
ftp     IN CNAME www.example.com ; punto finale dimenticato
`;
