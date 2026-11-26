// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Logica pura dell'analizzatore di log di accesso (nginx/Apache, formati «combined» e «common»). */

/** Limite di lettura di un file: oltre questa soglia si analizza solo l'inizio. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Righe più lunghe sono considerate non valide (protegge da righe binarie o enormi). */
export const MAX_LINE_LENGTH = 8000;
/** Numero massimo di chiavi distinte per ogni classifica (limita la memoria su log molto vari). */
export const MAX_KEYS = 100_000;
/** Righe non valide di cui si conserva un esempio. */
export const MAX_INVALID_SAMPLES = 20;

export interface LogEntry {
  ip: string;
  time: string;
  hour: number;
  method: string;
  target: string;
  status: number;
  bytes: number;
  /** null nel formato «common». */
  agent: string | null;
  format: 'combined' | 'common';
}

const LINE_RE =
  /^(\S+) (\S+) (\S+) \[([^\]]*)\] "((?:[^"\\]|\\.)*)" (\d{3}) (\d+|-)(?: "((?:[^"\\]|\\.)*)" "((?:[^"\\]|\\.)*)")?(?:\s.*)?$/;
const TIME_RE = /^\d{1,2}\/[A-Za-z]{3}\/\d{4}:(\d{2}):\d{2}:\d{2} [+-]\d{4}$/;
const REQUEST_RE = /^([A-Z]+) (.*?)(?: HTTP\/[\d.]+)?$/;

/** Interpreta una riga di log; restituisce null se non è nel formato common/combined. */
export function parseLine(line: string): LogEntry | null {
  if (line.length > MAX_LINE_LENGTH) return null;
  const m = LINE_RE.exec(line);
  if (!m) return null;
  const t = TIME_RE.exec(m[4]);
  if (!t) return null;
  const hour = Number(t[1]);
  if (hour > 23) return null;
  const status = Number(m[6]);
  if (status < 100 || status > 599) return null;
  const req = REQUEST_RE.exec(m[5]);
  const method = req ? req[1] : '-';
  const target = req ? req[2] : m[5];
  const combined = m[9] !== undefined;
  const agent = combined && m[9] !== '-' ? m[9] : null;
  return {
    ip: m[1],
    time: m[4],
    hour,
    method,
    target: target || '-',
    status,
    bytes: m[7] === '-' ? 0 : Number(m[7]),
    agent,
    format: combined ? 'combined' : 'common',
  };
}

// --- user-agent ---

export type AgentKind = 'bot' | 'tool' | 'browser' | 'other';
export interface AgentClass {
  /** Nome riconosciuto oppure un identificativo speciale che inizia con «~» (~empty, ~otherbot, ~other). */
  label: string;
  kind: AgentKind;
}

const KNOWN_BOTS: [RegExp, string][] = [
  [/Googlebot|AdsBot-Google|Google-InspectionTool|GoogleOther|Mediapartners-Google/i, 'Googlebot'],
  [/bingbot|BingPreview|msnbot/i, 'Bingbot'],
  [/Applebot/i, 'Applebot'],
  [/DuckDuckBot|DuckAssistBot/i, 'DuckDuckBot'],
  [/YandexBot|YandexImages/i, 'YandexBot'],
  [/Baiduspider/i, 'Baiduspider'],
  [/Slurp/i, 'Yahoo Slurp'],
  [/AhrefsBot/i, 'AhrefsBot'],
  [/SemrushBot/i, 'SemrushBot'],
  [/MJ12bot/i, 'MJ12bot'],
  [/DotBot/i, 'DotBot'],
  [/PetalBot/i, 'PetalBot'],
  [/Bytespider/i, 'Bytespider'],
  [/GPTBot|ChatGPT-User|OAI-SearchBot/i, 'OpenAI'],
  [/ClaudeBot|Claude-Web|anthropic-ai/i, 'Anthropic'],
  [/PerplexityBot/i, 'PerplexityBot'],
  [/CCBot/i, 'CCBot'],
  [/facebookexternalhit|meta-externalagent|facebot/i, 'Facebook'],
  [/Twitterbot/i, 'Twitterbot'],
  [/LinkedInBot/i, 'LinkedInBot'],
  [/Slackbot/i, 'Slackbot'],
  [/TelegramBot/i, 'TelegramBot'],
  [/WhatsApp/i, 'WhatsApp'],
  [/UptimeRobot/i, 'UptimeRobot'],
  [/Pingdom/i, 'Pingdom'],
  [/SeznamBot/i, 'SeznamBot'],
];
const KNOWN_TOOLS: [RegExp, string][] = [
  [/^curl\//i, 'curl'],
  [/^Wget/i, 'Wget'],
  [/python-requests|python-urllib|aiohttp|httpx/i, 'Python'],
  [/Go-http-client/i, 'Go'],
  [/okhttp/i, 'okhttp'],
  [/axios|node-fetch|undici/i, 'Node.js'],
  [/^Java\/|Apache-HttpClient/i, 'Java'],
  [/libwww-perl/i, 'Perl'],
  [/PostmanRuntime/i, 'Postman'],
];
const BROWSERS: [RegExp, string][] = [
  [/\bEdg(e|A|iOS)?\//, 'Edge'],
  [/\bOPR\/|Opera/, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\/|Chromium\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

/** Riconosce bot noti, strumenti da riga di comando e famiglie di browser a partire dallo user-agent. */
export function classifyAgent(ua: string | null): AgentClass {
  if (ua === null || ua.trim() === '') return { label: '~empty', kind: 'other' };
  for (const [re, name] of KNOWN_BOTS) if (re.test(ua)) return { label: name, kind: 'bot' };
  if (/bot|crawl|spider|scrap|fetch/i.test(ua) && !/^Mozilla\/5\.0 \((?!compatible)/.test(ua)) return { label: '~otherbot', kind: 'bot' };
  for (const [re, name] of KNOWN_TOOLS) if (re.test(ua)) return { label: name, kind: 'tool' };
  for (const [re, name] of BROWSERS) if (re.test(ua)) return { label: name, kind: 'browser' };
  if (/bot|crawl|spider/i.test(ua)) return { label: '~otherbot', kind: 'bot' };
  return { label: '~other', kind: 'other' };
}

// --- filtri ---

export interface Filter {
  /** Codici separati da virgola o spazio: 404, 4xx, 400-499. */
  status: string;
  /** Indirizzi separati da virgola; con «*» finale vale come prefisso (192.168.*). */
  ip: string;
  /** Testo contenuto nell'indirizzo richiesto (maiuscole contano). */
  path: string;
}

type StatusRange = [number, number];

/** Interpreta il filtro sugli stati; i pezzi non riconosciuti vengono restituiti in `bad`. */
export function parseStatusFilter(text: string): { ranges: StatusRange[]; bad: string[] } {
  const ranges: StatusRange[] = [];
  const bad: string[] = [];
  for (const tok of text.split(/[\s,;]+/).filter(Boolean)) {
    let m = /^([1-5])xx$/i.exec(tok);
    if (m) {
      ranges.push([Number(m[1]) * 100, Number(m[1]) * 100 + 99]);
      continue;
    }
    m = /^(\d{3})$/.exec(tok);
    if (m) {
      ranges.push([Number(m[1]), Number(m[1])]);
      continue;
    }
    m = /^(\d{3})-(\d{3})$/.exec(tok);
    if (m && Number(m[1]) <= Number(m[2])) {
      ranges.push([Number(m[1]), Number(m[2])]);
      continue;
    }
    bad.push(tok);
  }
  return { ranges, bad };
}

/** Pezzi del filtro non interpretabili (mostrati all'utente invece di ignorarli in silenzio). */
export function filterProblems(f: Filter): string[] {
  return parseStatusFilter(f.status).bad;
}

/** Costruisce il test da applicare a ogni richiesta; un filtro vuoto lascia passare tutto. */
export function compileFilter(f: Filter): (e: LogEntry) => boolean {
  const { ranges } = parseStatusFilter(f.status);
  const ips = f.ip.split(/[\s,;]+/).filter(Boolean);
  const path = f.path.trim();
  const hasStatus = f.status.trim() !== '';
  return (e) => {
    if (hasStatus && !ranges.some(([a, b]) => e.status >= a && e.status <= b)) return false;
    if (ips.length > 0 && !ips.some((p) => (p.endsWith('*') ? e.ip.startsWith(p.slice(0, -1)) : e.ip === p))) return false;
    if (path !== '' && !e.target.includes(path)) return false;
    return true;
  };
}

// --- statistiche ---

export interface AgentCount {
  count: number;
  kind: AgentKind;
}

export interface LogStats {
  /** Righe fisiche lette (comprese le vuote). */
  lineNo: number;
  /** Righe non vuote. */
  lines: number;
  valid: number;
  invalid: number;
  invalidSamples: { line: number; text: string }[];
  /** Richieste che passano il filtro. */
  matched: number;
  bytes: number;
  formats: { combined: number; common: number };
  ips: Map<string, number>;
  urls: Map<string, number>;
  statuses: Map<number, number>;
  methods: Map<string, number>;
  agents: Map<string, AgentCount>;
  hours: number[];
  /** Vero se una classifica ha raggiunto MAX_KEYS e alcune voci distinte non sono state contate. */
  capped: boolean;
}

export function createStats(): LogStats {
  return {
    lineNo: 0, lines: 0, valid: 0, invalid: 0, invalidSamples: [], matched: 0, bytes: 0,
    formats: { combined: 0, common: 0 },
    ips: new Map(), urls: new Map(), statuses: new Map(), methods: new Map(), agents: new Map(),
    hours: new Array<number>(24).fill(0),
    capped: false,
  };
}

function bump<K>(stats: LogStats, map: Map<K, number>, key: K): void {
  const cur = map.get(key);
  if (cur !== undefined) map.set(key, cur + 1);
  else if (map.size < MAX_KEYS) map.set(key, 1);
  else stats.capped = true;
}

/** Percorso senza parametri (la query può contenere dati personali e moltiplica le voci). */
export function pathOf(target: string): string {
  const q = target.search(/[?#]/);
  return q < 0 ? target : target.slice(0, q) || '/';
}

/** Aggiunge una richiesta alle statistiche (se passa il filtro). */
export function addEntry(stats: LogStats, e: LogEntry, test: (e: LogEntry) => boolean): void {
  stats.valid++;
  stats.formats[e.format]++;
  if (!test(e)) return;
  stats.matched++;
  stats.bytes += e.bytes;
  stats.hours[e.hour]++;
  bump(stats, stats.ips, e.ip);
  bump(stats, stats.urls, pathOf(e.target));
  bump(stats, stats.statuses, e.status);
  bump(stats, stats.methods, e.method);
  const cls = classifyAgent(e.agent);
  const cur = stats.agents.get(cls.label);
  if (cur) cur.count++;
  else if (stats.agents.size < MAX_KEYS) stats.agents.set(cls.label, { count: 1, kind: cls.kind });
  else stats.capped = true;
}

/**
 * Legge al massimo `maxLines` righe di `text` a partire da `pos` e restituisce la nuova posizione
 * (uguale a text.length a fine testo). Si chiama a blocchi per non bloccare l'interfaccia.
 */
export function consume(stats: LogStats, text: string, pos: number, maxLines: number, test: (e: LogEntry) => boolean): number {
  let n = 0;
  while (pos < text.length && n < maxLines) {
    let end = text.indexOf('\n', pos);
    if (end < 0) end = text.length;
    let line = text.slice(pos, end);
    pos = end + 1;
    n++;
    stats.lineNo++;
    if (line.endsWith('\r')) line = line.slice(0, -1);
    if (line.trim() === '') continue;
    stats.lines++;
    const e = parseLine(line);
    if (e) addEntry(stats, e, test);
    else {
      stats.invalid++;
      if (stats.invalidSamples.length < MAX_INVALID_SAMPLES) stats.invalidSamples.push({ line: stats.lineNo, text: line.slice(0, 200) });
    }
  }
  return Math.min(pos, text.length);
}

/** Analisi completa e sincrona (comoda nei test e per testi piccoli). */
export function analyze(text: string, filter: Filter = { status: '', ip: '', path: '' }, topN = 10): Summary {
  const stats = createStats();
  const test = compileFilter(filter);
  consume(stats, text, 0, Number.POSITIVE_INFINITY, test);
  return summarize(stats, topN);
}

export interface Ranked<K = string> {
  key: K;
  count: number;
}

export interface Summary {
  lines: number;
  valid: number;
  invalid: number;
  invalidSamples: { line: number; text: string }[];
  matched: number;
  bytes: number;
  uniqueIps: number;
  /** Formato prevalente tra le righe valide; «mixed» se ci sono entrambi. */
  format: 'combined' | 'common' | 'mixed' | 'none';
  topUrls: Ranked[];
  topIps: Ranked[];
  /** Conteggio per classe di stato (1xx...5xx), sempre tutte e cinque. */
  classes: Ranked[];
  statuses: Ranked<number>[];
  methods: Ranked[];
  agents: (Ranked & { kind: AgentKind })[];
  botRequests: number;
  hours: number[];
  capped: boolean;
}

export function top<K>(map: Map<K, number>, n: number): Ranked<K>[] {
  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || (String(a.key) < String(b.key) ? -1 : 1))
    .slice(0, n);
}

export function summarize(stats: LogStats, topN: number): Summary {
  const classes: Ranked[] = ['1xx', '2xx', '3xx', '4xx', '5xx'].map((key) => ({ key, count: 0 }));
  for (const [code, count] of stats.statuses) classes[Math.floor(code / 100) - 1].count += count;
  const agents = [...stats.agents.entries()]
    .map(([key, v]) => ({ key, count: v.count, kind: v.kind }))
    .sort((a, b) => b.count - a.count || (a.key < b.key ? -1 : 1));
  const { combined, common } = stats.formats;
  return {
    lines: stats.lines,
    valid: stats.valid,
    invalid: stats.invalid,
    invalidSamples: stats.invalidSamples,
    matched: stats.matched,
    bytes: stats.bytes,
    uniqueIps: stats.ips.size,
    format: combined && common ? 'mixed' : combined ? 'combined' : common ? 'common' : 'none',
    topUrls: top(stats.urls, topN),
    topIps: top(stats.ips, topN),
    classes,
    statuses: top(stats.statuses, topN),
    methods: top(stats.methods, topN),
    agents: agents.slice(0, topN),
    botRequests: agents.filter((a) => a.kind === 'bot').reduce((s, a) => s + a.count, 0),
    hours: [...stats.hours],
    capped: stats.capped,
  };
}

/** Taglia il testo all'ultima riga completa (dopo una lettura troncata a metà riga). */
export function trimToLastNewline(text: string): string {
  const i = text.lastIndexOf('\n');
  return i < 0 ? text : text.slice(0, i + 1);
}

/** Dimensione leggibile (1,5 MB) con il separatore decimale della lingua. */
export function formatBytes(n: number, locale = 'it'): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = n;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v.toLocaleString(locale, { maximumFractionDigits: u === 0 ? 0 : 1 })} ${units[u]}`;
}
