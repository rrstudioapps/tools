// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Parser di user-agent scritto a mano: regole ordinate, nessuna dipendenza, nessuna rete. */

export interface Named {
  name: string;
  version: string;
}

export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'bot' | 'tv' | 'console' | 'unknown';

/** Avvertenze mostrate accanto al risultato (i testi stanno nel dizionario). */
export type UaNote = 'brave' | 'win' | 'macSafari' | 'macFrozen' | 'iosFrozen' | 'androidFrozen' | 'reduced';

export interface ParsedUa {
  browser: Named | null;
  engine: Named | null;
  os: Named | null;
  device: DeviceType;
  /** Nome del bot riconosciuto (Googlebot, bingbot...) o null. */
  bot: string | null;
  notes: UaNote[];
}

export interface ParseHints {
  /** `navigator.maxTouchPoints`: serve a smascherare un iPad che si presenta come Mac. */
  touchPoints?: number;
}

export const MAX_LINES = 5000;
export const MAX_UA_LENGTH = 1000;

const BOTS: readonly (readonly [string, RegExp])[] = [
  ['Googlebot', /\b(Googlebot(?:-[A-Za-z]+)?|AdsBot-Google(?:-Mobile)?|GoogleOther|Google-InspectionTool|Storebot-Google|APIs-Google|Mediapartners-Google)\b/],
  ['bingbot', /\b(bingbot|BingPreview|adidxbot|msnbot)\b/i],
  ['Yahoo Slurp', /\b(Slurp)\b/],
  ['DuckDuckBot', /\b(DuckDuckBot|DuckDuckGo-Favicons-Bot)\b/],
  ['Baiduspider', /\b(Baiduspider(?:-[a-z]+)?)\b/i],
  ['YandexBot', /\b(Yandex(?:Bot|Images|Metrika|Mobile(?:Bot)?|Direct))\b/],
  ['Applebot', /\b(Applebot)\b/],
  ['facebookexternalhit', /\b(facebookexternalhit|Facebot)\b/],
  ['Twitterbot', /\b(Twitterbot)\b/],
  ['LinkedInBot', /\b(LinkedInBot)\b/],
  ['Slackbot', /\b(Slackbot(?:-LinkExpanding)?|Slack-ImgProxy)\b/],
  ['TelegramBot', /\b(TelegramBot)\b/],
  ['Discordbot', /\b(Discordbot)\b/],
  ['WhatsApp', /^(WhatsApp)\//],
  ['AhrefsBot', /\b(AhrefsBot)\b/],
  ['SemrushBot', /\b(SemrushBot)\b/],
  ['MJ12bot', /\b(MJ12bot)\b/],
  ['DotBot', /\b(DotBot)\b/],
  ['PetalBot', /\b(PetalBot)\b/],
  ['GPTBot', /\b(GPTBot|ChatGPT-User|OAI-SearchBot)\b/],
  ['ClaudeBot', /\b(ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai)\b/],
  ['PerplexityBot', /\b(PerplexityBot|Perplexity-User)\b/],
  ['Bytespider', /\b(Bytespider)\b/],
  ['CCBot', /\b(CCBot)\b/],
  ['Amazonbot', /\b(Amazonbot)\b/],
  ['UptimeRobot', /\b(UptimeRobot)\b/],
  ['Lighthouse', /\b(Chrome-Lighthouse)\b/],
  ['HeadlessChrome', /\b(HeadlessChrome)\b/],
  ['curl', /^(curl)\//i],
  ['Wget', /^(Wget)\//i],
  ['python-requests', /^(python-requests|python-urllib|Python-urllib|aiohttp)\b/],
  ['Go-http-client', /^(Go-http-client)\//],
  ['node-fetch', /^(node-fetch|axios|undici)\b/],
  ['Java', /^(Java)\//],
];

// «CUBOT» è una marca di telefoni Android, non un bot
const GENERIC_BOT = /(?:^|[\s;(/+-])(?!cubot)([\w.-]*(?:bot|crawler|spider|scraper)[\w.-]*)/i;

function major(v: string): number {
  return Number.parseInt(v, 10);
}

const WINDOWS: Record<string, string> = { '10.0': '10/11', '6.3': '8.1', '6.2': '8', '6.1': '7', '6.0': 'Vista', '5.2': 'XP x64', '5.1': 'XP', '5.0': '2000' };

const BROWSERS: readonly (readonly [string, RegExp])[] = [
  ['Edge', /\bEdg(?:e|A|iOS)?\/([\d.]+)/],
  ['Opera', /\b(?:OPR|OPT|OPiOS)\/([\d.]+)/],
  // Opera Presto si dichiara sempre «Opera/9.80»: la versione vera è in «Version/»
  ['Opera', /\bOpera\/9\.80\b.*\bVersion\/([\d.]+)/],
  ['Opera', /\bOpera(?: Mini)?\/([\d.]+)/],
  ['Samsung Internet', /\bSamsungBrowser\/([\d.]+)/],
  ['Vivaldi', /\bVivaldi\/([\d.]+)/],
  ['Yandex Browser', /\bYaBrowser\/([\d.]+)/],
  ['UC Browser', /\bUCBrowser\/([\d.]+)/],
  ['Firefox', /\b(?:Firefox|FxiOS)\/([\d.]+)/],
  ['Internet Explorer', /\bMSIE ([\d.]+)/],
  ['Internet Explorer', /\bTrident\/[\d.]+.*\brv:([\d.]+)/],
  ['Chrome WebView', /;\s*wv\).*\bChrome\/([\d.]+)/],
  ['Chrome', /\b(?:HeadlessChrome|Chrome|CriOS|Chromium)\/([\d.]+)/],
  ['Safari', /\bVersion\/([\d.]+).*\bSafari\//],
];

function parseBrowser(ua: string): Named | null {
  for (const [name, re] of BROWSERS) {
    const m = re.exec(ua);
    if (m) return { name, version: m[1] };
  }
  return null;
}

function parseEngine(ua: string): Named | null {
  let m = /\bEdge\/(\d[\d.]*)/.exec(ua);
  if (m) return { name: 'EdgeHTML', version: m[1] };
  m = /\bTrident\/([\d.]+)/.exec(ua);
  if (m) return { name: 'Trident', version: m[1] };
  m = /\bPresto\/([\d.]+)/.exec(ua);
  if (m) return { name: 'Presto', version: m[1] };
  if (/(?<!like )\bGecko\/\d/.test(ua)) {
    const rv = /\brv:([\d.]+)/.exec(ua) ?? /\bGecko\/([\d.]+)/.exec(ua);
    return { name: 'Gecko', version: rv?.[1] ?? '' };
  }
  m = /\b(?:HeadlessChrome|Chrome|Chromium)\/([\d.]+)/.exec(ua);
  if (m && major(m[1]) >= 28) return { name: 'Blink', version: m[1] };
  m = /\bAppleWebKit\/([\d.]+)/.exec(ua);
  if (m) return { name: 'WebKit', version: m[1] };
  return null;
}

function parseOs(ua: string, hints: ParseHints): { os: Named | null; macLike: boolean } {
  let m = /\bWindows Phone (?:OS )?([\d.]+)/.exec(ua);
  if (m) return { os: { name: 'Windows Phone', version: m[1] }, macLike: false };
  m = /\bWindows NT ([\d.]+)/.exec(ua);
  if (m) return { os: { name: 'Windows', version: WINDOWS[m[1]] ?? m[1] }, macLike: false };
  m = /\bCPU (?:iPhone )?OS ([\d_]+)/.exec(ua);
  if (m && /\biPad\b/.test(ua)) return { os: { name: 'iPadOS', version: m[1].replaceAll('_', '.') }, macLike: false };
  if (m && /\b(?:iPhone|iPod)\b/.test(ua)) return { os: { name: 'iOS', version: m[1].replaceAll('_', '.') }, macLike: false };
  if (/\b(?:iPhone|iPod)\b/.test(ua)) return { os: { name: 'iOS', version: '' }, macLike: false };
  if (/\biPad\b/.test(ua)) return { os: { name: 'iPadOS', version: '' }, macLike: false };
  // UA ridotto di Chromium: «Android 10; K» è fisso, la versione vera non c'è
  if (/\bAndroid 10; K\)/.test(ua)) return { os: { name: 'Android', version: '' }, macLike: false };
  m = /\bAndroid(?: ([\d.]+))?/.exec(ua);
  if (m) return { os: { name: 'Android', version: m[1] ?? '' }, macLike: false };
  if (/\bCrOS\b/.test(ua)) return { os: { name: 'ChromeOS', version: '' }, macLike: false };
  m = /\bTizen ([\d.]+)/.exec(ua);
  if (m) return { os: { name: 'Tizen', version: m[1] }, macLike: false };
  if (/\bMacintosh\b|\bMac OS X\b/.test(ua)) {
    // Un iPad con "sito desktop" manda un UA da Mac: solo i punti di contatto lo tradiscono.
    if ((hints.touchPoints ?? 0) > 1) return { os: { name: 'iPadOS', version: '' }, macLike: true };
    const v = /\bMac OS X ([\d_.]+)/.exec(ua);
    return { os: { name: 'macOS', version: (v?.[1] ?? '').replaceAll('_', '.') }, macLike: true };
  }
  if (/\bLinux\b|\bX11\b/.test(ua)) return { os: { name: 'Linux', version: '' }, macLike: false };
  return { os: null, macLike: false };
}

function parseDevice(ua: string, os: Named | null, bot: string | null): DeviceType {
  if (bot) return 'bot';
  if (!ua) return 'unknown';
  if (/\b(?:PlayStation|Xbox|Nintendo)\b/i.test(ua)) return 'console';
  if (/\b(?:SMART-TV|SmartTV|Tizen|Web0S|WebOS|HbbTV|Roku|AppleTV|CrKey|BRAVIA|Android TV|GoogleTV)\b/i.test(ua)) return 'tv';
  if (os?.name === 'iPadOS' || /\b(?:iPad|Tablet|Kindle|Silk)\b/.test(ua)) return 'tablet';
  if (os?.name === 'Android') return /\bMobile\b/.test(ua) ? 'mobile' : 'tablet';
  if (os?.name === 'iOS' || os?.name === 'Windows Phone' || /\bMobile\b/.test(ua)) return 'mobile';
  if (os) return 'desktop';
  return 'unknown';
}

function detectBot(ua: string): string | null {
  for (const [name, re] of BOTS) if (re.test(ua)) return name;
  const m = GENERIC_BOT.exec(ua);
  return m ? m[1] : null;
}

/** Analizza una stringa user-agent. Non lancia mai: un UA vuoto o strano dà un risultato "sconosciuto". */
export function parseUserAgent(raw: string, hints: ParseHints = {}): ParsedUa {
  const ua = raw.trim().slice(0, MAX_UA_LENGTH);
  const bot = detectBot(ua);
  const browser = parseBrowser(ua);
  const engine = parseEngine(ua);
  const { os, macLike } = parseOs(ua, hints);
  const notes: UaNote[] = [];
  if (browser?.name === 'Chrome') notes.push('brave');
  if (os?.name === 'Windows' && os.version === '10/11') notes.push('win');
  if (macLike && os?.name === 'macOS' && (browser?.name === 'Safari' || browser?.name === 'Chrome')) notes.push('macSafari');
  if (macLike && os?.name === 'macOS' && /^10[._]15(?:[._]7)?$/.test(os.version)) notes.push('macFrozen');
  if ((os?.name === 'iOS' || os?.name === 'iPadOS') && os.version.startsWith('18.') && browser?.name === 'Safari' && major(browser.version) >= 26) {
    notes.push('iosFrozen');
  }
  if (/\bAndroid 10; K\)/.test(ua)) notes.push('androidFrozen');
  if (browser && /^\d+\.0\.0\.0$/.test(browser.version) && ['Chrome', 'Edge', 'Opera'].includes(browser.name)) notes.push('reduced');
  return { browser, engine, os, device: parseDevice(ua, os, bot), bot, notes };
}

/** Formato «combined» di nginx e Apache: richiesta, stato, byte, provenienza, user-agent. */
const COMBINED = /" \d{3} (?:\d+|-) "[^"]*" "((?:[^"\\]|\\.)*)"/;
const REQUEST_LINE = /^[A-Z]+ \S+ HTTP\/[\d.]+$/;

/**
 * Estrae l'user-agent da una riga: una riga di log o un'intestazione `User-Agent: ...`.
 * Stringa vuota se la riga di log non ne ha uno (non va scambiata la richiesta o la provenienza per un user-agent).
 */
export function extractUa(line: string): string {
  const t = line.trim();
  const combined = COMBINED.exec(t);
  if (combined) return combined[1].trim() === '-' ? '' : combined[1].trim();
  const fields = [...t.matchAll(/"([^"]*)"/g)].map((m) => m[1].trim());
  if (fields.length > 0) {
    return fields.filter((s) => s !== '' && s !== '-' && !REQUEST_LINE.test(s)).at(-1) ?? '';
  }
  return t.replace(/^user-agent:\s*/i, '');
}

export interface UaRow {
  /** Numero di riga nell'input (da 1). */
  line: number;
  ua: string;
  parsed: ParsedUa;
}

export interface Count {
  name: string;
  n: number;
  /** Percentuale sul totale delle righe analizzate (0-100, una cifra decimale). */
  pct: number;
}

export type CountDimension = 'browser' | 'os' | 'device' | 'bot';

export interface Analysis {
  rows: UaRow[];
  truncated: boolean;
}

/** Analizza un UA per riga (righe vuote ignorate, al massimo `MAX_LINES`). */
export function analyzeLines(text: string, hintsFor?: (ua: string) => ParseHints): Analysis {
  const rows: UaRow[] = [];
  let truncated = false;
  const lines = text.split(/\r\n|\r|\n/);
  for (let i = 0; i < lines.length; i++) {
    const ua = extractUa(lines[i]);
    if (!ua) continue;
    if (rows.length >= MAX_LINES) {
      truncated = true;
      break;
    }
    rows.push({ line: i + 1, ua: ua.slice(0, MAX_UA_LENGTH), parsed: parseUserAgent(ua, hintsFor?.(ua))});
  }
  return { rows, truncated };
}

/** Conteggi per dimensione, dal più frequente (a parità, ordine alfabetico). Il nome vuoto significa "sconosciuto". */
export function countBy(rows: readonly UaRow[], dim: CountDimension, withVersion = false): Count[] {
  const map = new Map<string, number>();
  for (const r of rows) {
    const p = r.parsed;
    let key = '';
    if (dim === 'device') key = p.device;
    else if (dim === 'bot') {
      if (!p.bot) continue;
      key = p.bot;
    } else {
      const v = dim === 'browser' ? p.browser : p.os;
      if (v) key = withVersion && v.version ? `${v.name} ${v.version.split(/[._]/)[0] ?? ''}`.trim() : v.name;
    }
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  const total = dim === 'bot' ? [...map.values()].reduce((a, b) => a + b, 0) : rows.length;
  return [...map.entries()]
    .map(([name, n]) => ({ name, n, pct: total > 0 ? Math.round((n / total) * 1000) / 10 : 0 }))
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

/** Cella di testo "Nome versione" (vuota se sconosciuto). */
export function label(v: Named | null): string {
  return v ? (v.version ? `${v.name} ${v.version}` : v.name) : '';
}

const TSV_HEAD: readonly string[] = ['#', 'Browser', 'Engine', 'OS', 'Device', 'Bot', 'User-Agent'];

/** Percentuale con il separatore decimale della lingua. */
export const formatPct = (n: number, lang: 'it' | 'en'): string => (lang === 'it' ? String(n).replace('.', ',') : String(n));

/** Tabella delle righe in TSV (per incollarla in un foglio di calcolo). */
export function rowsToTsv(rows: readonly UaRow[], head: readonly string[] = TSV_HEAD, deviceName: (d: DeviceType) => string = (d) => d): string {
  const clean = (s: string): string => s.replace(/[\t\r\n]+/g, ' ');
  const body = rows.map((r) =>
    [r.line, label(r.parsed.browser), label(r.parsed.engine), label(r.parsed.os), deviceName(r.parsed.device), r.parsed.bot ?? '', clean(r.ua)].join('\t'),
  );
  return [head.join('\t'), ...body].join('\n');
}
