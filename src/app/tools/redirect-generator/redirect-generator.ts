// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Redirect da un elenco «vecchio nuovo» per Apache, nginx, Cloudflare Pages e Netlify; doppioni, catene e cicli. Logica pura. */

export const MAX_RULES = 2000;
export const MAX_INPUT = 200_000;
export const MAX_URL = 2000;
export const CODES = [301, 302, 307, 308] as const;
export type Code = (typeof CODES)[number];
export type Target = 'apache' | 'nginx' | 'cloudflare' | 'netlify';

/** Limiti di Cloudflare Pages per il file `_redirects`. */
export const CF_MAX_STATIC = 2000;
export const CF_MAX_LINE = 1000;

export type Level = 'error' | 'warn' | 'info';
export interface Issue {
  level: Level;
  code: string;
  line: number;
  value: string;
  extra: string;
}
const issue = (level: Level, code: string, line = 0, value = '', extra = ''): Issue => ({ level, code, line, value, extra });

export interface Rule {
  line: number;
  /** Percorso di partenza, codificato. */
  path: string;
  /** Query di partenza senza «?» (vuota: qualunque). */
  query: string;
  /** Destinazione: percorso o URL assoluto. */
  to: string;
  code: Code;
}

export interface Options {
  code: Code;
  /** Dominio del sito: le destinazioni assolute su quell'host contano come interne. */
  site: string;
  /** Sostituisce le catene con un solo salto. */
  flatten: boolean;
}

export interface Result {
  rules: Rule[];
  issues: Issue[];
}

const BASE = 'http://x.invalid';

interface Address {
  host: string;
  path: string;
  query: string;
  hash: string;
}

/** RFC 3986: «%c3» e «%C3», «%61» e «a» sono lo stesso indirizzo (altrimenti nginx avrebbe due `location` uguali). */
const normalizeEscapes = (path: string): string =>
  path.replace(/%[0-9a-f]{2}/gi, (h) => {
    const c = String.fromCharCode(parseInt(h.slice(1), 16));
    return /[A-Za-z0-9._~-]/.test(c) ? c : h.toUpperCase();
  });

/** Legge «/percorso?query#frammento» o un URL http/https. */
function parseAddress(raw: string): Address | null {
  if (raw.length > MAX_URL) return null;
  const absolute = /^https?:\/\/[^/]/i.test(raw);
  if (!absolute && (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\'))) return null;
  try {
    const u = new URL(raw, BASE);
    return { host: absolute ? u.host : '', path: normalizeEscapes(u.pathname), query: u.search.slice(1), hash: u.hash };
  } catch {
    return null;
  }
}

export function normalizeSite(site: string): string {
  const s = site.trim();
  if (!s) return '';
  try {
    return new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`).host;
  } catch {
    return '';
  }
}

/** Percorso senza codifica percentuale (Apache e nginx confrontano questo). Null se contiene caratteri di controllo o la codifica è rotta. */
export function decodePath(path: string): string | null {
  try {
    const d = decodeURIComponent(path);
    // eslint-disable-next-line no-control-regex
    return /[\u0000-\u001f\u007f]/.test(d) ? null : d;
  } catch {
    return null;
  }
}

interface Draft extends Rule {
  /** Destinazione interna come chiave «percorso?query», null se esterna. */
  next: { path: string; query: string } | null;
}

const keyOf = (path: string, query: string): string => (query ? `${path}?${query}` : path);

function parseLines(text: string, opts: Options, issues: Issue[]): Draft[] {
  const site = normalizeSite(opts.site);
  const rows: { n: number; from: Address; to: Address; rawTo: string; code: Code }[] = [];
  const lines = text.slice(0, MAX_INPUT).split(/\r?\n/);
  if (text.length > MAX_INPUT) issues.push(issue('error', 'tooLong', 0, String(MAX_INPUT)));
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i].trim();
    const n = i + 1;
    if (!row || row.startsWith('#')) continue;
    // separatori: spazi, tabulazioni, «->», «=>», oppure «,» e «;» seguiti da un indirizzo
    const parts = row.split(/\s+(?:->|=>)\s+|\s*[,;]\s*(?=\/|https?:|\d{3}$)|\s+/i).filter(Boolean);
    if (parts.length < 2 || parts.length > 3) {
      issues.push(issue('error', 'line', n, row.slice(0, 80)));
      continue;
    }
    let code: Code = opts.code;
    if (parts.length === 3) {
      const c = CODES.find((x) => String(x) === parts[2]);
      if (!c) {
        issues.push(issue('error', 'status', n, parts[2].slice(0, 20)));
        continue;
      }
      code = c;
    }
    const from = parseAddress(parts[0]);
    if (!from || decodePath(from.path) === null) {
      issues.push(issue('error', 'from', n, parts[0].slice(0, 80)));
      continue;
    }
    const to = parseAddress(parts[1]);
    if (!to) {
      issues.push(issue('error', 'to', n, parts[1].slice(0, 80)));
      continue;
    }
    if (from.hash) {
      issues.push(issue('error', 'fromHash', n, parts[0].slice(0, 80)));
      continue;
    }
    if (rows.length >= MAX_RULES) {
      issues.push(issue('error', 'tooMany', n, String(MAX_RULES)));
      break;
    }
    rows.push({ n, from, to, rawTo: parts[1], code });
  }

  const hosts = new Set(rows.map((r) => r.from.host).filter(Boolean));
  if (site) hosts.add(site);
  if (hosts.size > 1) issues.push(issue('warn', 'hosts', 0, [...hosts].slice(0, 5).join(', ')));
  if (rows.some((r) => r.from.host)) issues.push(issue('info', 'hostIgnored'));

  return rows.map(({ n, from, to, rawTo, code }) => {
    const internal = !to.host || hosts.has(to.host);
    // una destinazione sullo stesso host diventa un percorso
    const target = internal ? keyOf(to.path, to.query) + to.hash : new URL(rawTo).href;
    return { line: n, path: from.path, query: from.query, to: target, code, next: internal ? { path: to.path, query: to.query } : null };
  });
}

/** Regola che si applica a un indirizzo: prima quella con la query uguale, poi quella valida per ogni query. */
function lookup(map: Map<string, Draft>, a: { path: string; query: string }): Draft | undefined {
  return (a.query ? map.get(keyOf(a.path, a.query)) : undefined) ?? map.get(a.path);
}

const isTemporary = (c: Code): boolean => c === 302 || c === 307;

export function buildRules(text: string, opts: Options): Result {
  const issues: Issue[] = [];
  const map = new Map<string, Draft>();
  for (const d of parseLines(text, opts, issues)) {
    const key = keyOf(d.path, d.query);
    const prev = map.get(key);
    if (!prev) map.set(key, d);
    else if (prev.to === d.to && prev.code === d.code) issues.push(issue('warn', 'duplicate', d.line, key, String(prev.line)));
    else issues.push(issue('error', 'conflict', d.line, key, String(prev.line)));
  }

  const rules: Rule[] = [];
  const looping = new Set<Draft>();
  const inCycle = new Set<Draft>();
  /** Per ogni regola già visitata, quanti salti mancano alla fine (per non ripercorrere le catene). */
  const ends = new Map<Draft, { to: string; hops: number; temporary: boolean }>();

  for (const start of map.values()) {
    const path: Draft[] = [];
    const onPath = new Set<Draft>();
    let d: Draft | undefined = start;
    while (d && !ends.has(d) && !looping.has(d) && !onPath.has(d)) {
      path.push(d);
      onPath.add(d);
      d = d.next ? lookup(map, d.next) : undefined;
    }
    if (d && (onPath.has(d) || looping.has(d))) {
      if (onPath.has(d)) {
        const cycle = path.slice(path.indexOf(d));
        for (const c of cycle) inCycle.add(c);
        const names = [...cycle, d].map((c) => keyOf(c.path, c.query));
        issues.push(issue('error', cycle.length === 1 ? 'self' : 'cycle', cycle[0].line, names.slice(0, 8).join(' → ')));
      }
      for (const p of path) looping.add(p);
      continue;
    }
    let end = d ? ends.get(d)! : null;
    for (let i = path.length - 1; i >= 0; i--) {
      const p: Draft = path[i];
      end = end
        ? { to: end.to, hops: end.hops + 1, temporary: end.temporary || isTemporary(p.code) }
        : { to: p.to, hops: 1, temporary: isTemporary(p.code) };
      ends.set(p, end);
    }
  }

  for (const d of map.values()) {
    if (looping.has(d)) {
      if (!inCycle.has(d)) issues.push(issue('error', 'intoCycle', d.line, keyOf(d.path, d.query)));
      continue;
    }
    const end = ends.get(d)!;
    let { to, code } = d;
    if (end.hops > 1) {
      issues.push(issue('warn', opts.flatten ? 'chainFixed' : 'chain', d.line, keyOf(d.path, d.query), end.to));
      if (opts.flatten) {
        to = end.to;
        // un salto temporaneo nella catena: il collegamento diretto non può essere permanente
        if (end.temporary && !isTemporary(code)) {
          code = code === 308 ? 307 : 302;
          issues.push(issue('info', 'downgraded', d.line, keyOf(d.path, d.query), String(code)));
        }
      }
    }
    rules.push({ line: d.line, path: d.path, query: d.query, to, code });
  }
  // le regole con la query sono più specifiche e vanno prima
  rules.sort((a, b) => Number(!a.query) - Number(!b.query));
  return { rules, issues };
}

// --- formati ------------------------------------------------------------------------------------------------------

const reEscape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Apache: tra virgolette se serve (le barre rovesciate del modello sono già quelle dell'espressione regolare). */
const apacheQuote = (s: string): string => (/[\s"]/.test(s) ? `"${s.replace(/"/g, '\\"')}"` : s);
const nginxQuote = (s: string): string => (/[\s;{}"'\\]/.test(s) ? `"${s.replace(/["\\]/g, '\\$&')}"` : s);

/** Destinazione a cui, se non ne ha una propria, si aggiunge la query della richiesta (prima del frammento). */
function withArgs(to: string, args: string): string {
  const hash = to.indexOf('#');
  const head = hash < 0 ? to : to.slice(0, hash);
  return head.includes('?') ? to : head + args + (hash < 0 ? '' : to.slice(hash));
}

function apache(rules: readonly Rule[]): string {
  const out = ['RewriteEngine On'];
  for (const r of rules) {
    // nel .htaccess il modello non ha la barra iniziale e si confronta col percorso decodificato
    const pattern = apacheQuote(`^${reEscape(decodePath(r.path)!.slice(1))}$`);
    // «$» e «%» nella destinazione sarebbero riferimenti a gruppi
    const to = r.to.replace(/[$%\\]/g, '\\$&');
    const flags = [`R=${r.code}`, 'L', 'NE'];
    if (r.query) {
      out.push(`RewriteCond %{QUERY_STRING} ${apacheQuote(`^${reEscape(r.query)}$`)}`);
      if (!r.to.split('#')[0].includes('?')) flags.push('QSD');
    }
    out.push(`RewriteRule ${pattern} ${to} [${flags.join(',')}]`);
  }
  return out.join('\n') + '\n';
}

function nginx(rules: readonly Rule[]): string {
  const out: string[] = [];
  for (const r of rules) {
    // «$» avvierebbe una variabile di nginx
    const to = r.to.replace(/\$/g, '%24');
    if (r.query) {
      // $request_uri è l'indirizzo grezzo, ancora codificato, query compresa
      const uri = `${r.path}?${r.query}`.replace(/\$/g, '%24').replace(/["\\]/g, '\\$&');
      out.push(`if ($request_uri = "${uri}") { return ${r.code} ${nginxQuote(to)}; }`);
    } else {
      out.push(`location = ${nginxQuote(decodePath(r.path)!)} { return ${r.code} ${nginxQuote(withArgs(to, '$is_args$args'))}; }`);
    }
  }
  return out.length ? out.join('\n') + '\n' : '';
}

export interface Output {
  text: string;
  /** Problemi propri del formato scelto. */
  issues: Issue[];
}

function redirectsFile(rules: readonly Rule[], target: 'cloudflare' | 'netlify'): Output {
  const issues: Issue[] = [];
  const out: string[] = [];
  for (const r of rules) {
    const key = keyOf(r.path, r.query);
    let params = '';
    if (r.query) {
      if (target === 'cloudflare') {
        issues.push(issue('warn', 'cfQuery', r.line, key));
        continue;
      }
      const pairs = r.query.split('&');
      if (!pairs.every((p) => /^[^=]+=[^=]+$/.test(p))) {
        issues.push(issue('warn', 'ntQuery', r.line, key));
        continue;
      }
      params = ' ' + pairs.join(' ');
    }
    if (r.path.includes('*') || /\/:[A-Za-z]/.test(r.path)) issues.push(issue('warn', 'splat', r.line, key));
    const line = `${r.path}${params} ${r.to} ${r.code}`;
    if (target === 'cloudflare' && line.length > CF_MAX_LINE) {
      issues.push(issue('warn', 'cfLine', r.line, key, String(CF_MAX_LINE)));
      continue;
    }
    out.push(line);
  }
  if (target === 'cloudflare' && out.length > CF_MAX_STATIC) issues.push(issue('warn', 'cfMany', 0, String(CF_MAX_STATIC)));
  return { text: out.length ? out.join('\n') + '\n' : '', issues };
}

export function formatRules(rules: readonly Rule[], target: Target): Output {
  if (rules.length === 0) return { text: '', issues: [] };
  if (target === 'apache') return { text: apache(rules), issues: [] };
  if (target === 'nginx') return { text: nginx(rules), issues: [] };
  return redirectsFile(rules, target);
}
