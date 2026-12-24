// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Lettura di un file HAR 1.2, riepilogo delle richieste e ripulitura dei dati riservati. Logica pura, senza Angular. */

export const MAX_HAR_BYTES = 50 * 1024 * 1024;
export const MAX_ENTRIES = 20_000;

export type ResourceType = 'document' | 'script' | 'style' | 'image' | 'font' | 'xhr' | 'media' | 'other';
export const RESOURCE_TYPES: readonly ResourceType[] = ['document', 'script', 'style', 'image', 'font', 'xhr', 'media', 'other'];

export const PHASES = ['blocked', 'dns', 'connect', 'ssl', 'send', 'wait', 'receive'] as const;
export type Phase = (typeof PHASES)[number];

export type SortKey = 'start' | 'time' | 'size';

export interface HarRequest {
  /** Posizione nel file (da 1). */
  index: number;
  method: string;
  url: string;
  domain: string;
  path: string;
  status: number;
  statusText: string;
  mime: string;
  type: ResourceType;
  /** Millisecondi dall'inizio della prima richiesta. */
  start: number;
  /** Durata totale in millisecondi. */
  time: number;
  /** Fasi in millisecondi; `connect` è al netto di `ssl` (nel file lo comprende). */
  phases: Record<Phase, number>;
  /** Byte passati in rete (0 per le risposte dalla cache o se il file non lo dice). */
  transferred: number;
  /** Byte del contenuto decodificato. */
  contentSize: number;
  failed: boolean;
  error: string;
}

export interface Group {
  key: string;
  count: number;
  transferred: number;
  contentSize: number;
}

export interface HarSummary {
  count: number;
  transferred: number;
  contentSize: number;
  /** Dal primo avvio all'ultima risposta, in millisecondi. */
  duration: number;
  errors: number;
  redirects: number;
  byType: Group[];
  byDomain: Group[];
  slowest: HarRequest[];
}

export interface HarData {
  requests: HarRequest[];
  summary: HarSummary;
  /** Voci scartate perché senza richiesta o data leggibile. */
  skipped: number;
  onContentLoad: number | null;
  onLoad: number | null;
}

export type HarErrorCode = 'json' | 'format' | 'empty' | 'tooMany' | 'tooBig';

export class HarError extends Error {
  constructor(readonly code: HarErrorCode) {
    super(code);
  }
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const obj = (v: unknown): Obj => (isObj(v) ? v : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
/** Numero non negativo, altrimenti -1 (nel formato HAR -1 significa «non disponibile»). */
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : -1);

/** Legge il JSON e controlla che sia un HAR; restituisce l'oggetto `log`. */
function readLog(text: string): { log: Obj; entries: unknown[] } {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new HarError('json');
  }
  const log = obj(obj(data)['log']);
  const entries = log['entries'];
  if (!Array.isArray(entries)) throw new HarError('format');
  if (entries.length === 0) throw new HarError('empty');
  if (entries.length > MAX_ENTRIES) throw new HarError('tooMany');
  return { log, entries };
}

export function resourceType(mime: string, path: string, declared = ''): ResourceType {
  // `_resourceType` è l'estensione di Chrome: più affidabile del tipo MIME quando c'è
  const hint: Record<string, ResourceType> = {
    document: 'document', script: 'script', stylesheet: 'style', image: 'image', font: 'font', xhr: 'xhr', fetch: 'xhr', media: 'media',
  };
  if (Object.hasOwn(hint, declared)) return hint[declared];
  const m = mime.toLowerCase().split(';')[0].trim();
  if (m === 'text/html' || m === 'application/xhtml+xml') return 'document';
  if (/(java|ecma)script/.test(m)) return 'script';
  if (m === 'text/css') return 'style';
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('font/') || /font-(woff|sfnt|ttf|otf)|x-font/.test(m)) return 'font';
  if (m.startsWith('audio/') || m.startsWith('video/')) return 'media';
  if (/json|xml|event-stream|grpc|protobuf/.test(m)) return 'xhr';
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? '';
  if (['js', 'mjs'].includes(ext)) return 'script';
  if (ext === 'css') return 'style';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'ico'].includes(ext)) return 'image';
  if (['woff', 'woff2', 'ttf', 'otf'].includes(ext)) return 'font';
  return 'other';
}

function splitUrl(url: string): { domain: string; path: string } {
  if (url.startsWith('data:')) return { domain: 'data:', path: url.slice(0, 60) };
  try {
    const u = new URL(url);
    return { domain: u.host || u.protocol, path: u.pathname + u.search };
  } catch {
    return { domain: '?', path: url };
  }
}

function readPhases(raw: Obj): Record<Phase, number> {
  const out = {} as Record<Phase, number>;
  for (const p of PHASES) out[p] = Math.max(0, num(raw[p]));
  out.connect = Math.max(0, out.connect - out.ssl);
  return out;
}

function transferredBytes(response: Obj): number {
  const own = num(response['_transferSize']);
  if (own >= 0) return own;
  const head = num(response['headersSize']);
  const body = num(response['bodySize']);
  if (head >= 0 || body >= 0) return Math.max(0, head) + Math.max(0, body);
  return 0;
}

export function parseHar(text: string): HarData {
  const { log, entries } = readLog(text);
  const requests: HarRequest[] = [];
  const startedAt: number[] = [];
  let skipped = 0;
  entries.forEach((raw, i) => {
    const e = obj(raw);
    const request = obj(e['request']);
    const response = obj(e['response']);
    const url = str(request['url']);
    const at = Date.parse(str(e['startedDateTime']));
    if (!url || Number.isNaN(at)) {
      skipped++;
      return;
    }
    const { domain, path } = splitUrl(url);
    const content = obj(response['content']);
    const mime = str(content['mimeType']);
    const phases = readPhases(obj(e['timings']));
    const total = num(e['time']);
    const status = Math.max(0, num(response['status']));
    const error = str(response['_error']);
    requests.push({
      index: i + 1,
      method: str(request['method']) || 'GET',
      url,
      domain,
      path,
      status,
      statusText: str(response['statusText']),
      mime,
      type: resourceType(mime, path.split('?')[0], str(e['_resourceType'])),
      start: 0,
      time: total >= 0 ? total : PHASES.reduce((sum, p) => sum + phases[p], 0),
      phases,
      transferred: transferredBytes(response),
      contentSize: Math.max(0, num(content['size'])),
      failed: status === 0 || status >= 400 || error !== '',
      error,
    });
    startedAt.push(at);
  });
  if (requests.length === 0) throw new HarError('format');
  const first = startedAt.reduce((a, b) => Math.min(a, b), Infinity);
  requests.forEach((r, i) => (r.start = startedAt[i] - first));
  const timings = obj(obj(list(log['pages'])[0])['pageTimings']);
  const moment = (v: unknown): number | null => (num(v) >= 0 ? num(v) : null);
  return {
    requests,
    summary: summarize(requests),
    skipped,
    onContentLoad: moment(timings['onContentLoad']),
    onLoad: moment(timings['onLoad']),
  };
}

function groupBy(requests: readonly HarRequest[], key: (r: HarRequest) => string): Group[] {
  const map = new Map<string, Group>();
  for (const r of requests) {
    const k = key(r);
    const g = map.get(k) ?? { key: k, count: 0, transferred: 0, contentSize: 0 };
    g.count++;
    g.transferred += r.transferred;
    g.contentSize += r.contentSize;
    map.set(k, g);
  }
  return [...map.values()].sort((a, b) => b.transferred - a.transferred || b.count - a.count || a.key.localeCompare(b.key));
}

export function summarize(requests: readonly HarRequest[], slowestCount = 5): HarSummary {
  return {
    count: requests.length,
    transferred: requests.reduce((s, r) => s + r.transferred, 0),
    contentSize: requests.reduce((s, r) => s + r.contentSize, 0),
    duration: requests.reduce((max, r) => Math.max(max, r.start + r.time), 0),
    errors: requests.filter((r) => r.failed).length,
    redirects: requests.filter((r) => r.status >= 300 && r.status < 400 && r.status !== 304).length,
    byType: groupBy(requests, (r) => r.type),
    byDomain: groupBy(requests, (r) => r.domain),
    slowest: sortRequests(requests, 'time').slice(0, slowestCount),
  };
}

export function sortRequests(requests: readonly HarRequest[], key: SortKey): HarRequest[] {
  const out = [...requests];
  if (key === 'start') return out.sort((a, b) => a.start - b.start || a.index - b.index);
  if (key === 'time') return out.sort((a, b) => b.time - a.time || a.index - b.index);
  return out.sort((a, b) => b.transferred - a.transferred || a.index - b.index);
}

export interface RequestFilter {
  text: string;
  type: ResourceType | 'all';
  errorsOnly: boolean;
}

export function filterRequests(requests: readonly HarRequest[], f: RequestFilter): HarRequest[] {
  const needle = f.text.trim().toLowerCase();
  return requests.filter(
    (r) =>
      (f.type === 'all' || r.type === f.type) &&
      (!f.errorsOnly || r.failed) &&
      (needle === '' || r.url.toLowerCase().includes(needle) || String(r.status) === needle || r.method.toLowerCase() === needle),
  );
}

// --- ripulitura ---

export const REDACTED = 'REDACTED';

const SENSITIVE_HEADER = /cookie|authorization|authenticate|token|secret|passw|api[-_]?key|session|csrf|xsrf|credential|signature|auth|^x-amz-/i;
const SENSITIVE_PARAM = /token|secret|passw|pwd|session|signature|auth|credential|jwt|saml|api[-_]?key|^x-amz-|^x-goog-|^(sig|key|sid|code|otp|pin)$/i;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]*/g;

function decodeName(name: string): string {
  try {
    return decodeURIComponent(name.replace(/\+/g, ' '));
  } catch {
    return name;
  }
}

/** Toglie i segreti da un indirizzo (o da un testo che ne contiene): parametri sensibili, credenziali nell'URL e JWT. */
export function redactText(value: string): string {
  return value
    .replace(/([a-z][a-z0-9+.-]{0,30}:\/\/)[^/\s?#@"'<>]+@/gi, `$1${REDACTED}@`)
    .replace(/([?&#;])([^=&#;?\s<>"']+)=([^&#;\s<>"']*)/g, (all, sep: string, name: string) =>
      SENSITIVE_PARAM.test(decodeName(name)) ? `${sep}${name}=${REDACTED}` : all,
    )
    .replace(JWT, REDACTED);
}

export interface Sanitized {
  text: string;
  /** Intestazioni, cookie, corpi e parametri tolti o mascherati. */
  removed: number;
}

/**
 * Ricostruisce il HAR copiando solo i campi noti: cookie, intestazioni riservate, corpi di richiesta e risposta,
 * messaggi WebSocket e campi proprietari (`_…`) restano fuori per costruzione.
 */
export function sanitizeHar(text: string): Sanitized {
  const { log, entries } = readLog(text);
  let removed = 0;

  const clean = (v: unknown): string => {
    const before = str(v);
    const after = redactText(before);
    if (after !== before) removed++;
    return after;
  };
  const headers = (v: unknown): { name: string; value: string }[] => {
    const out: { name: string; value: string }[] = [];
    for (const raw of list(v)) {
      const h = obj(raw);
      const name = str(h['name']);
      // `:authority` è solo il nome del server, anche se contiene «auth»
      if (name !== ':authority' && SENSITIVE_HEADER.test(name)) removed++;
      // `:path` di HTTP/2 è un indirizzo relativo: passa dalla stessa pulizia degli URL
      else out.push({ name, value: clean(h['value']) });
    }
    return out;
  };
  const query = (v: unknown): { name: string; value: string }[] =>
    list(v).map((raw) => {
      const q = obj(raw);
      const name = str(q['name']);
      if (!SENSITIVE_PARAM.test(decodeName(name))) return { name, value: clean(q['value']) };
      removed++;
      return { name, value: REDACTED };
    });
  const pick = (source: Obj, keys: readonly string[]): Obj => {
    const out: Obj = {};
    for (const k of keys) {
      const v = source[k];
      if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') out[k] = typeof v === 'string' ? clean(v) : v;
    }
    return out;
  };

  const outEntries = entries.map((raw) => {
    const e = obj(raw);
    const request = obj(e['request']);
    const response = obj(e['response']);
    const content = obj(response['content']);
    removed += list(request['cookies']).length + list(response['cookies']).length;
    if (request['postData'] !== undefined) removed++;
    if (content['text'] !== undefined) removed++;
    if (e['_webSocketMessages'] !== undefined) removed++;
    return {
      ...pick(e, ['pageref', 'startedDateTime', 'time', '_resourceType']),
      request: {
        ...pick(request, ['method', 'url', 'httpVersion', 'headersSize', 'bodySize']),
        cookies: [],
        headers: headers(request['headers']),
        queryString: query(request['queryString']),
      },
      response: {
        ...pick(response, ['status', 'statusText', 'httpVersion', 'redirectURL', 'headersSize', 'bodySize', '_transferSize', '_error']),
        cookies: [],
        headers: headers(response['headers']),
        content: pick(content, ['size', 'compression', 'mimeType']),
      },
      cache: {},
      timings: pick(obj(e['timings']), PHASES),
    };
  });

  const tool = (v: unknown): Obj => pick(obj(v), ['name', 'version']);
  const out = {
    log: {
      version: str(log['version']) || '1.2',
      creator: tool(log['creator']),
      ...(log['browser'] !== undefined ? { browser: tool(log['browser']) } : {}),
      pages: list(log['pages']).map((raw) => {
        const p = obj(raw);
        return { ...pick(p, ['startedDateTime', 'id', 'title']), pageTimings: pick(obj(p['pageTimings']), ['onContentLoad', 'onLoad']) };
      }),
      entries: outEntries,
    },
  };
  return { text: JSON.stringify(out, null, 2), removed };
}

// --- cascata ---

export interface Bar {
  /** Percentuali sulla durata totale. */
  left: number;
  width: number;
  segments: { phase: Phase; width: number }[];
}

/** Barra della cascata di una richiesta; le larghezze dei segmenti sono percentuali della barra. */
export function waterfallBar(r: HarRequest, duration: number): Bar {
  const total = duration > 0 ? duration : 1;
  const sum = PHASES.reduce((s, p) => s + r.phases[p], 0);
  return {
    left: Math.min(100, (r.start / total) * 100),
    width: Math.min(100, (r.time / total) * 100),
    segments: PHASES.filter((p) => r.phases[p] > 0).map((phase) => ({ phase, width: (r.phases[phase] / sum) * 100 })),
  };
}
