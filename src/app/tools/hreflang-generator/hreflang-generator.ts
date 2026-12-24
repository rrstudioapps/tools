// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Tag hreflang da un elenco lingua-URL (HTML, header HTTP, sitemap) e controllo di una sitemap esistente. Logica pura. */

export const MAX_ENTRIES = 100;
export const MAX_INPUT = 20_000;
export const MAX_SITEMAP = 500_000;
export const MAX_PAGES = 2000;
export const MAX_ISSUES = 100;
export const X_DEFAULT = 'x-default';

/** ISO 639-1: i soli codici lingua accettati da Google per hreflang. */
const LANGUAGES = new Set(
  ('aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ' +
    'ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv ' +
    'mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ' +
    'ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu').split(' '),
);

/** ISO 3166-1 alpha-2 (codici assegnati). */
const REGIONS = new Set(
  ('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ ' +
    'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT ' +
    'JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ ' +
    'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ ' +
    'TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' '),
);

/** ISO 15924: scritture che ha senso indicare in un hreflang. */
const SCRIPTS = new Set('Arab Armn Beng Cyrl Deva Geor Grek Guru Hans Hant Hebr Jpan Khmr Knda Kore Laoo Latn Mlym Mong Mymr Orya Sinh Taml Telu Thai Tibt'.split(' '));

export type Level = 'error' | 'warn' | 'info';
export interface Issue {
  level: Level;
  code: string;
  /** Riga dell'elenco (0 se il problema non riguarda una riga). */
  line: number;
  value: string;
  extra: string;
}
export interface Entry {
  code: string;
  url: string;
}

const issue = (level: Level, code: string, line = 0, value = '', extra = ''): Issue => ({ level, code, line, value, extra });

export type CodeCheck = { ok: true; code: string; underscore: boolean } | { ok: false; reason: 'format' | 'lang' | 'region' | 'script'; suggest: string };

/** Controlla un codice `lingua[-Scrittura][-REGIONE]` o `x-default` e lo restituisce con le maiuscole convenzionali. */
export function checkCode(raw: string): CodeCheck {
  const underscore = raw.includes('_');
  const s = raw.trim().replace(/_/g, '-').toLowerCase();
  if (s === X_DEFAULT) return { ok: true, code: X_DEFAULT, underscore };
  const m = /^([a-z]{2})(?:-([a-z]{4}))?(?:-([a-z]{2}))?$/.exec(s);
  if (!m) return { ok: false, reason: 'format', suggest: '' };
  const [, lang, sc, reg] = m;
  if (!LANGUAGES.has(lang)) return { ok: false, reason: 'lang', suggest: REGIONS.has(lang.toUpperCase()) ? `xx-${lang.toUpperCase()}` : '' };
  const script = sc ? sc[0].toUpperCase() + sc.slice(1) : '';
  if (script && !SCRIPTS.has(script)) return { ok: false, reason: 'script', suggest: '' };
  const region = reg?.toUpperCase() ?? '';
  if (region && !REGIONS.has(region)) return { ok: false, reason: 'region', suggest: region === 'UK' ? `${lang}-GB` : '' };
  return { ok: true, code: [lang, script, region].filter(Boolean).join('-'), underscore };
}

/** URL assoluto http/https in forma canonica, oppure null. */
export function absoluteUrl(raw: string): string | null {
  if (!/^https?:\/\/[^/]/i.test(raw)) return null;
  try {
    return new URL(raw).href;
  } catch {
    return null;
  }
}

export interface Parsed {
  entries: Entry[];
  issues: Issue[];
}

/** Legge l'elenco (una riga «codice URL») e controlla l'insieme. Le righe con errori restano fuori dall'output. */
export function parseEntries(text: string): Parsed {
  const issues: Issue[] = [];
  const entries: Entry[] = [];
  const seen = new Map<string, string>();
  const lines = text.slice(0, MAX_INPUT).split(/\r?\n/);
  if (text.length > MAX_INPUT) issues.push(issue('error', 'tooLong', 0, String(MAX_INPUT)));
  for (let i = 0; i < lines.length; i++) {
    const row = lines[i].trim();
    const n = i + 1;
    if (!row || row.startsWith('#')) continue;
    const m = /^([^\s,;|]+)(?:\s*[,;|]\s*|\s+)(\S+)$/.exec(row);
    if (!m) {
      issues.push(issue('error', 'line', n, row.slice(0, 80)));
      continue;
    }
    const c = checkCode(m[1]);
    if (!c.ok) {
      issues.push(issue('error', c.suggest ? `${c.reason}Hint` : c.reason, n, m[1], c.suggest));
      continue;
    }
    const url = absoluteUrl(m[2]);
    if (!url) {
      issues.push(issue('error', 'url', n, m[2].slice(0, 80)));
      continue;
    }
    const prev = seen.get(c.code);
    if (prev !== undefined) {
      issues.push(issue(prev === url ? 'warn' : 'error', prev === url ? 'dup' : 'conflict', n, c.code));
      continue;
    }
    if (entries.length >= MAX_ENTRIES) {
      issues.push(issue('error', 'tooMany', n, String(MAX_ENTRIES)));
      break;
    }
    if (c.underscore) issues.push(issue('warn', 'underscore', n, m[1], c.code));
    if (url.startsWith('http:')) issues.push(issue('warn', 'http', n, url));
    if (url.includes('#')) issues.push(issue('warn', 'fragment', n, url));
    seen.set(c.code, url);
    entries.push({ code: c.code, url });
  }
  issues.push(...checkSet(entries));
  return { entries, issues };
}

function checkSet(entries: readonly Entry[]): Issue[] {
  if (entries.length === 0) return [];
  const out: Issue[] = [];
  const codes = new Set(entries.map((e) => e.code));
  const real = entries.filter((e) => e.code !== X_DEFAULT);
  if (real.length < 2) out.push(issue('warn', 'alone'));
  if (!codes.has(X_DEFAULT)) out.push(issue('info', 'noXDefault'));
  const missing = new Set<string>();
  const byUrl = new Map<string, string[]>();
  for (const e of real) {
    const lang = e.code.split('-')[0];
    if (lang !== e.code && !codes.has(lang)) missing.add(lang);
    byUrl.set(e.url, [...(byUrl.get(e.url) ?? []), e.code]);
  }
  for (const lang of missing) out.push(issue('info', 'noGeneric', 0, lang));
  for (const [url, list] of byUrl) if (list.length > 1) out.push(issue('info', 'sameUrl', 0, list.join(', '), url));
  return out;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const attr = (s: string): string => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/** Tag da mettere nel `<head>` di **tutte** le pagine dell'elenco. */
export function htmlTags(entries: readonly Entry[]): string {
  return entries.map((e) => `<link rel="alternate" hreflang="${e.code}" href="${attr(e.url)}" />`).join('\n');
}

/** Header HTTP `Link` (RFC 8288), per file che non hanno un `<head>` come i PDF. */
export function linkHeader(entries: readonly Entry[]): string {
  if (entries.length === 0) return '';
  return 'Link: ' + entries.map((e) => `<${e.url}>; rel="alternate"; hreflang="${e.code}"`).join(', ');
}

/** Sitemap con un `<url>` per ogni indirizzo, ciascuno con tutte le alternative (se stesso compreso). */
export function sitemapXml(entries: readonly Entry[]): string {
  if (entries.length === 0) return '';
  const links = entries.map((e) => `    <xhtml:link rel="alternate" hreflang="${e.code}" href="${esc(e.url)}"/>`).join('\n');
  const urls = [...new Set(entries.map((e) => e.url))].map((u) => `  <url>\n    <loc>${esc(u)}</loc>\n${links}\n  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"\n        xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls}\n</urlset>\n`;
}

// --- controllo di una sitemap esistente ---------------------------------------------------------------------------

function stripComments(xml: string): string {
  let out = '';
  let from = 0;
  for (;;) {
    const a = xml.indexOf('<!--', from);
    if (a < 0) return out + xml.slice(from);
    out += xml.slice(from, a);
    const b = xml.indexOf('-->', a + 4);
    if (b < 0) return out;
    from = b + 3;
  }
}

function unescapeXml(s: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (all, e: string) => {
    if (e[0] !== '#') return named[e.toLowerCase()];
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });
}

interface Page {
  url: string;
  /** codice → URL alternativo */
  alts: Map<string, string>;
  targets: Set<string>;
}

export interface SitemapReport {
  pages: number;
  links: number;
  issues: Issue[];
}

/** Controlla autoriferimento, reciprocità e codici degli `xhtml:link` di una sitemap. */
export function checkSitemap(xml: string): SitemapReport {
  if (xml.length > MAX_SITEMAP) return { pages: 0, links: 0, issues: [issue('error', 'smTooLong', 0, String(MAX_SITEMAP))] };
  const issues: Issue[] = [];
  const pages = new Map<string, Page>();
  const chunks = stripComments(xml).split(/<\/url\s*>/);
  chunks.pop();
  let links = 0;
  for (const chunk of chunks) {
    // l'ultimo <url del blocco (ricerca lineare, anche con tag mai chiusi)
    let start = -1;
    for (const m of chunk.matchAll(/<url[\s>]/g)) start = m.index;
    if (start < 0) continue;
    const body = chunk.slice(start);
    const loc = /<loc\s*>(?:\s*<!\[CDATA\[([^<]*?)\]\]>\s*|([^<]*))<\/loc\s*>/.exec(body);
    const raw = loc ? (loc[1] ?? unescapeXml(loc[2])).trim() : '';
    const url = absoluteUrl(raw);
    if (!url) {
      issues.push(issue('error', 'smLoc', 0, raw.slice(0, 80)));
      continue;
    }
    if (pages.has(url)) {
      issues.push(issue('warn', 'smDupLoc', 0, url));
      continue;
    }
    if (pages.size >= MAX_PAGES) {
      issues.push(issue('error', 'smTooMany', 0, String(MAX_PAGES)));
      break;
    }
    const page: Page = { url, alts: new Map(), targets: new Set() };
    pages.set(url, page);
    for (const tag of body.match(/<(?:[\w-]+:)?link\b[^<>]*>/g) ?? []) {
      const a: Record<string, string> = {};
      for (const m of tag.matchAll(/\s([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[m[1]] = unescapeXml(m[2] ?? m[3]);
      if (a['rel'] !== 'alternate' || a['hreflang'] === undefined) continue;
      links++;
      const c = checkCode(a['hreflang']);
      if (!c.ok || c.underscore) {
        issues.push(issue('error', 'smCode', 0, a['hreflang'].slice(0, 40), url));
        continue;
      }
      const href = absoluteUrl(a['href'] ?? '');
      if (!href) {
        issues.push(issue('error', 'smHref', 0, (a['href'] ?? '').slice(0, 80), url));
        continue;
      }
      const prev = page.alts.get(c.code);
      if (prev !== undefined && prev !== href) issues.push(issue('error', 'smConflict', 0, c.code, url));
      page.alts.set(c.code, href);
      page.targets.add(href);
    }
  }
  if (pages.size === 0) {
    if (issues.length === 0) issues.push(issue('error', 'smEmpty'));
    return { pages: 0, links, issues };
  }
  checkPages(pages, issues);
  return { pages: pages.size, links, issues };
}

function checkPages(pages: Map<string, Page>, issues: Issue[]): void {
  const external = new Set<string>();
  let anyDefault = false;
  let anyAlt = false;
  for (const p of pages.values()) {
    if (p.targets.size === 0) {
      issues.push(issue('warn', 'smNoAlt', 0, p.url));
      continue;
    }
    anyAlt = true;
    if (p.alts.has(X_DEFAULT)) anyDefault = true;
    if (!p.targets.has(p.url)) issues.push(issue('error', 'smNoSelf', 0, p.url));
    for (const [code, href] of p.alts) {
      if (href === p.url) continue;
      const other = pages.get(href);
      if (!other) {
        external.add(href);
        continue;
      }
      if (code === X_DEFAULT) continue;
      // il codice con cui l'altra pagina descrive se stessa deve essere quello che le diamo noi
      const own = [...other.alts].filter(([c, u]) => u === href && c !== X_DEFAULT).map(([c]) => c);
      if (own.length > 0 && !own.includes(code)) issues.push(issue('error', 'smMismatch', 0, href, `${code} ≠ ${own.join(', ')}`));
    }
    for (const href of p.targets) {
      const other = pages.get(href);
      if (href !== p.url && other && !other.targets.has(p.url)) issues.push(issue('error', 'smNoReturn', 0, p.url, href));
    }
  }
  for (const url of external) issues.push(issue('warn', 'smExternal', 0, url));
  if (anyAlt && !anyDefault) issues.push(issue('info', 'noXDefault'));
}
