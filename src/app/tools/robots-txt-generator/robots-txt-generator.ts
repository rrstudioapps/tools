// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Crawler di addestramento AI più noti (consigliati dai rispettivi gestori per escludere i contenuti dall'addestramento). */
export const AI_CRAWLERS: readonly string[] = [
  'GPTBot', 'ChatGPT-User', 'OAI-SearchBot', 'CCBot', 'Google-Extended', 'anthropic-ai', 'ClaudeBot', 'Claude-Web',
  'PerplexityBot', 'Applebot-Extended', 'Bytespider', 'Meta-ExternalAgent', 'FacebookBot', 'cohere-ai', 'Diffbot',
  'Omgilibot', 'ImagesiftBot', 'Amazonbot',
];

export interface RobotsGroup {
  /** User-agent, uno per riga. */
  agents: string;
  disallow: string;
  allow: string;
  /** Secondi; vuoto = non scrivere la riga. */
  crawlDelay: string;
}

export const emptyGroup = (): RobotsGroup => ({ agents: '*', disallow: '', allow: '', crawlDelay: '' });

export const MAX_GROUPS = 30;
export const MAX_SITEMAP_URLS = 50000;
export const MAX_SITEMAP_BYTES = 50 * 1024 * 1024;

const lines = (text: string): string[] => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '');
const unique = (list: string[]): string[] => [...new Set(list)];

/** Gruppo con tutti gli AI crawler del preset bloccati. */
export function aiGroup(): RobotsGroup {
  return { agents: AI_CRAWLERS.join('\n'), disallow: '/', allow: '', crawlDelay: '' };
}

/** Il gruppo del preset è già presente (stessi user-agent e `Disallow: /`)? */
export function hasAiGroup(groups: readonly RobotsGroup[]): boolean {
  return groups.some((g) => {
    const a = new Set(lines(g.agents).map((x) => x.toLowerCase()));
    return AI_CRAWLERS.every((c) => a.has(c.toLowerCase())) && lines(g.disallow).includes('/');
  });
}

/** Testo del robots.txt: gruppi separati da una riga vuota, Sitemap in fondo. Gruppi senza user-agent saltati. */
export function buildRobots(groups: readonly RobotsGroup[], sitemaps: string): string {
  const blocks: string[] = [];
  for (const g of groups) {
    const agents = unique(lines(g.agents));
    if (agents.length === 0) continue;
    const out = agents.map((a) => `User-agent: ${a}`);
    const dis = unique(lines(g.disallow));
    const allow = unique(lines(g.allow));
    for (const p of allow) out.push(`Allow: ${p}`);
    for (const p of dis) out.push(`Disallow: ${p}`);
    // «Disallow:» vuoto = tutto permesso: rende valido un gruppo senza regole
    if (dis.length === 0 && allow.length === 0) out.push('Disallow:');
    const delay = g.crawlDelay.trim();
    if (delay !== '') out.push(`Crawl-delay: ${delay}`);
    blocks.push(out.join('\n'));
  }
  const maps = unique(lines(sitemaps)).map((s) => `Sitemap: ${s}`);
  if (maps.length > 0) blocks.push(maps.join('\n'));
  return blocks.length === 0 ? '' : blocks.join('\n\n') + '\n';
}

export type IssueCode = 'noAgent' | 'badAgent' | 'path' | 'pathSpace' | 'delay' | 'sitemap' | 'blockAll' | 'dupAgent' | 'conflict' | 'tooManyGroups';

export interface Issue {
  code: IssueCode;
  /** Gruppo (da 1) a cui si riferisce; 0 se generale. */
  group: number;
  value: string;
  /** Gli «error» rendono il file sbagliato; i «warn» sono avvisi. */
  level: 'error' | 'warn';
}

const validPath = (p: string): boolean => p.startsWith('/') || p.startsWith('*');
/** Un user-agent è un token senza spazi né due punti (o `*`). */
const validAgent = (a: string): boolean => a === '*' || /^[A-Za-z0-9._\-/]+$/.test(a);

export function isAbsoluteUrl(text: string): boolean {
  if (!/^https?:\/\//i.test(text)) return false;
  try {
    return new URL(text).hostname !== '';
  } catch {
    return false;
  }
}

/** Controlli sugli errori comuni. */
export function lintRobots(groups: readonly RobotsGroup[], sitemaps: string): Issue[] {
  const issues: Issue[] = [];
  if (groups.length > MAX_GROUPS) issues.push({ code: 'tooManyGroups', group: 0, value: String(MAX_GROUPS), level: 'error' });
  const agentGroup = new Map<string, number>();
  groups.forEach((g, i) => {
    const n = i + 1;
    const agents = unique(lines(g.agents));
    if (agents.length === 0) issues.push({ code: 'noAgent', group: n, value: '', level: 'error' });
    for (const a of agents) {
      if (!validAgent(a)) issues.push({ code: 'badAgent', group: n, value: a, level: 'error' });
      const key = a.toLowerCase();
      const prev = agentGroup.get(key);
      if (prev !== undefined && prev !== n) issues.push({ code: 'dupAgent', group: n, value: a, level: 'warn' });
      else agentGroup.set(key, n);
    }
    const dis = lines(g.disallow);
    const allow = lines(g.allow);
    for (const p of [...dis, ...allow]) {
      if (!validPath(p)) issues.push({ code: 'path', group: n, value: p, level: 'error' });
      else if (/\s/.test(p)) issues.push({ code: 'pathSpace', group: n, value: p, level: 'warn' });
    }
    for (const p of dis) if (allow.includes(p)) issues.push({ code: 'conflict', group: n, value: p, level: 'warn' });
    if (agents.includes('*') && dis.includes('/') && !allow.some((p) => p !== '')) issues.push({ code: 'blockAll', group: n, value: '', level: 'warn' });
    const d = g.crawlDelay.trim();
    if (d !== '' && !(/^\d+(\.\d+)?$/.test(d) && Number(d) <= 86400)) issues.push({ code: 'delay', group: n, value: d, level: 'error' });
  });
  for (const s of lines(sitemaps)) if (!isAbsoluteUrl(s)) issues.push({ code: 'sitemap', group: 0, value: s, level: 'error' });
  return issues;
}

/** Ricostruisce i gruppi da un JSON del link condiviso; scarta tutto ciò che non ha la forma attesa. */
export function parseGroups(json: string): RobotsGroup[] {
  try {
    const data: unknown = JSON.parse(json);
    if (!Array.isArray(data)) return [];
    const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
    return data.slice(0, MAX_GROUPS).flatMap((x): RobotsGroup[] => {
      if (typeof x !== 'object' || x === null) return [];
      const o = x as Record<string, unknown>;
      return [{ agents: str(o['agents'], 1000), disallow: str(o['disallow'], 2000), allow: str(o['allow'], 2000), crawlDelay: str(o['crawlDelay'], 10) }];
    });
  } catch {
    return [];
  }
}

// ---- sitemap.xml ----

export type ChangeFreq = '' | 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
export const CHANGE_FREQS: readonly ChangeFreq[] = ['', 'always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never'];

export interface SitemapOptions {
  /** Data W3C (AAAA-MM-GG o con ora); vuoto = omessa. */
  lastmod: string;
  changefreq: ChangeFreq;
  /** 0.0-1.0; vuoto = omessa. */
  priority: string;
}

export function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** Data W3C Datetime valida: AAAA-MM-GG, opzionalmente con ora e fuso. */
export function isValidLastmod(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return false;
  return m[4] === undefined || (Number(m[4]) < 24 && Number(m[5]) < 60 && (m[6] === undefined || Number(m[6]) < 60));
}

export const isValidPriority = (s: string): boolean => /^(0(\.\d+)?|1(\.0+)?)$/.test(s.trim().replace(',', '.'));

export type UrlIssueCode = 'notAbsolute' | 'badScheme' | 'badUrl' | 'tooLong' | 'duplicate' | 'otherHost' | 'tooMany' | 'tooBig' | 'lastmod' | 'priority' | 'fragment';

export interface UrlIssue {
  code: UrlIssueCode;
  /** Riga dell'elenco (da 1); 0 se generale. */
  line: number;
  value: string;
  level: 'error' | 'warn';
}

export interface SitemapResult {
  xml: string;
  /** URL scritti nel file. */
  count: number;
  issues: UrlIssue[];
  bytes: number;
}

/** Costruisce la sitemap dall'elenco incollato (un URL per riga). Le righe non valide sono saltate e segnalate. */
export function buildSitemap(text: string, opts: SitemapOptions): SitemapResult {
  const issues: UrlIssue[] = [];
  const urls: string[] = [];
  const seen = new Set<string>();
  let host = '';
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const n = i + 1;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(line)) {
      issues.push({ code: 'notAbsolute', line: n, value: line, level: 'error' });
      return;
    }
    if (!/^https?:\/\//i.test(line)) {
      issues.push({ code: 'badScheme', line: n, value: line, level: 'error' });
      return;
    }
    let u: URL;
    try {
      u = new URL(line);
    } catch {
      issues.push({ code: 'badUrl', line: n, value: line, level: 'error' });
      return;
    }
    if (u.hostname === '') {
      issues.push({ code: 'badUrl', line: n, value: line, level: 'error' });
      return;
    }
    if (u.hash !== '') {
      u.hash = '';
      issues.push({ code: 'fragment', line: n, value: line, level: 'warn' });
    }
    const href = u.href;
    if (href.length > 2048) {
      issues.push({ code: 'tooLong', line: n, value: line.slice(0, 60) + '…', level: 'error' });
      return;
    }
    if (seen.has(href)) {
      issues.push({ code: 'duplicate', line: n, value: line, level: 'warn' });
      return;
    }
    if (host === '') host = u.host;
    else if (u.host !== host) issues.push({ code: 'otherHost', line: n, value: line, level: 'warn' });
    seen.add(href);
    urls.push(href);
  });

  const lastmod = opts.lastmod.trim();
  const priority = opts.priority.trim().replace(',', '.');
  let useLastmod = true;
  let usePriority = true;
  if (lastmod !== '' && !isValidLastmod(lastmod)) {
    issues.push({ code: 'lastmod', line: 0, value: lastmod, level: 'error' });
    useLastmod = false;
  }
  if (priority !== '' && !isValidPriority(priority)) {
    issues.push({ code: 'priority', line: 0, value: priority, level: 'error' });
    usePriority = false;
  }
  let kept = urls;
  if (urls.length > MAX_SITEMAP_URLS) {
    issues.push({ code: 'tooMany', line: 0, value: String(urls.length), level: 'error' });
    kept = urls.slice(0, MAX_SITEMAP_URLS);
  }
  if (kept.length === 0) return { xml: '', count: 0, issues, bytes: 0 };

  const extra =
    (useLastmod && lastmod !== '' ? `    <lastmod>${escapeXml(lastmod)}</lastmod>\n` : '') +
    (opts.changefreq !== '' ? `    <changefreq>${opts.changefreq}</changefreq>\n` : '') +
    (usePriority && priority !== '' ? `    <priority>${escapeXml(priority)}</priority>\n` : '');
  const body = kept.map((u) => `  <url>\n    <loc>${escapeXml(u)}</loc>\n${extra}  </url>\n`).join('');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}</urlset>\n`;
  const bytes = new TextEncoder().encode(xml).length;
  if (bytes > MAX_SITEMAP_BYTES) issues.push({ code: 'tooBig', line: 0, value: String(bytes), level: 'error' });
  return { xml, count: kept.length, issues, bytes };
}
