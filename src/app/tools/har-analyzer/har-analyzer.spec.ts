// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  HarError, MAX_ENTRIES, REDACTED, filterRequests, parseHar, redactText, resourceType, sanitizeHar, sortRequests, waterfallBar,
} from './har-analyzer';

const entry = (over: Record<string, unknown> = {}, response: Record<string, unknown> = {}, url = 'https://example.com/') => ({
  startedDateTime: '2026-01-01T10:00:00.000Z',
  time: 100,
  request: { method: 'GET', url, httpVersion: 'HTTP/2', headers: [], queryString: [], cookies: [], headersSize: -1, bodySize: 0 },
  response: { status: 200, statusText: 'OK', headers: [], cookies: [], content: { size: 1000, mimeType: 'text/html' }, redirectURL: '', headersSize: 100, bodySize: 400, ...response },
  cache: {},
  timings: { blocked: -1, dns: 10, connect: 30, ssl: 20, send: 5, wait: 40, receive: 15 },
  ...over,
});
const har = (entries: unknown[], extra: Record<string, unknown> = {}) => JSON.stringify({ log: { version: '1.2', creator: { name: 'x', version: '1' }, entries, ...extra } });
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof HarError ? e.code : 'altro';
  }
  return 'nessuno';
};

describe('lettura', () => {
  it('rifiuta testo che non è un HAR', () => {
    expect(code(() => parseHar('{'))).toBe('json');
    expect(code(() => parseHar('[]'))).toBe('format');
    expect(code(() => parseHar('{"log":{}}'))).toBe('format');
    expect(code(() => parseHar(har([])))).toBe('empty');
    expect(code(() => parseHar(har([{}, null])))).toBe('format');
    expect(code(() => parseHar(har(new Array(MAX_ENTRIES + 1).fill(0))))).toBe('tooMany');
  });

  it('calcola tempi, peso e fasi (ssl è compreso in connect)', () => {
    const d = parseHar('\uFEFF' + har([entry()]));
    const r = d.requests[0];
    expect(r.phases).toEqual({ blocked: 0, dns: 10, connect: 10, ssl: 20, send: 5, wait: 40, receive: 15 });
    expect(r.time).toBe(100);
    expect(r.transferred).toBe(500);
    expect(r.contentSize).toBe(1000);
    expect(r.domain).toBe('example.com');
    expect(r.failed).toBe(false);
  });

  it('preferisce _transferSize e somma le fasi se manca il tempo totale', () => {
    const d = parseHar(har([entry({ time: undefined }, { _transferSize: 0 })]));
    expect(d.requests[0].transferred).toBe(0);
    expect(d.requests[0].time).toBe(100);
  });

  it('riepiloga errori, reindirizzamenti, durata, gruppi e voci scartate', () => {
    const d = parseHar(
      har(
        [
          entry({ startedDateTime: '2026-01-01T10:00:01.000Z', time: 500 }, { status: 404, _transferSize: 10 }, 'https://cdn.test/a.js'),
          entry({}, { status: 301, _transferSize: 20 }),
          entry({}, { status: 0, _error: 'net::ERR_FAILED', _transferSize: 0 }, 'https://cdn.test/b'),
          { request: { url: 'https://x.test/' } },
        ],
        { pages: [{ pageTimings: { onContentLoad: 120, onLoad: -1 } }] },
      ),
    );
    expect(d.skipped).toBe(1);
    expect(d.summary.count).toBe(3);
    expect(d.summary.errors).toBe(2);
    expect(d.summary.redirects).toBe(1);
    expect(d.summary.duration).toBe(1500);
    expect(d.summary.byDomain.map((g) => [g.key, g.count, g.transferred])).toEqual([['example.com', 1, 20], ['cdn.test', 2, 10]]);
    expect(d.summary.slowest[0].status).toBe(404);
    expect(d.onContentLoad).toBe(120);
    expect(d.onLoad).toBeNull();
  });

  it('riconosce il tipo di risorsa', () => {
    expect(resourceType('text/html; charset=utf-8', '/')).toBe('document');
    expect(resourceType('application/javascript', '/a')).toBe('script');
    expect(resourceType('application/ld+json', '/a')).toBe('xhr');
    expect(resourceType('image/svg+xml', '/a')).toBe('image');
    expect(resourceType('application/octet-stream', '/a.woff2')).toBe('font');
    expect(resourceType('text/plain', '/a', 'fetch')).toBe('xhr');
    expect(resourceType('', '/a', 'constructor')).toBe('other');
  });

  it('filtra e ordina', () => {
    const d = parseHar(har([entry({ time: 10 }), entry({ time: 90 }, { status: 500 }, 'https://api.test/x')]));
    expect(filterRequests(d.requests, { text: 'api', type: 'all', errorsOnly: false })).toHaveLength(1);
    expect(filterRequests(d.requests, { text: '500', type: 'all', errorsOnly: true })).toHaveLength(1);
    expect(filterRequests(d.requests, { text: '', type: 'image', errorsOnly: false })).toHaveLength(0);
    expect(sortRequests(d.requests, 'time').map((r) => r.index)).toEqual([2, 1]);
    expect(sortRequests(d.requests, 'start').map((r) => r.index)).toEqual([1, 2]);
  });

  it('disegna la barra in percentuale', () => {
    const d = parseHar(har([entry()]));
    const bar = waterfallBar(d.requests[0], 200);
    expect(bar.left).toBe(0);
    expect(bar.width).toBe(50);
    expect(bar.segments.reduce((s, x) => s + x.width, 0)).toBeCloseTo(100);
    expect(waterfallBar(d.requests[0], 0).width).toBe(100);
  });
});

describe('ripulitura', () => {
  it('maschera parametri, credenziali e JWT', () => {
    expect(redactText('https://a.test/p?q=1&access_token=abc#id_token=zz')).toBe(`https://a.test/p?q=1&access_token=${REDACTED}#id_token=${REDACTED}`);
    expect(redactText('https://bob:pw@a.test/')).toBe(`https://${REDACTED}@a.test/`);
    expect(redactText('x eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig_-9 y')).toBe(`x ${REDACTED} y`);
    expect(redactText('/cb?code=42&lang=it')).toBe(`/cb?code=${REDACTED}&lang=it`);
    expect(redactText('/x?%74oken=1')).toBe(`/x?%74oken=${REDACTED}`);
  });

  it('non lascia cookie, autorizzazioni, corpi né campi proprietari', () => {
    const e = entry({ _initiator: { url: 'SEGRETO1' }, _webSocketMessages: [{ data: 'SEGRETO2' }], connection: 'SEGRETO3' });
    e.request = {
      ...e.request,
      url: 'https://a.test/?token=SEGRETO4',
      headers: [{ name: 'Authorization', value: 'Bearer SEGRETO5' }, { name: 'Cookie', value: 'SEGRETO6' }, { name: 'X-Api-Key', value: 'SEGRETO7' }, { name: ':path', value: '/?sid=SEGRETO8' }, { name: 'Accept', value: '*/*' }, { name: ':authority', value: 'a.test' }],
      queryString: [{ name: 'token', value: 'SEGRETO4' }],
      cookies: [{ name: 's', value: 'SEGRETO9' }],
      postData: { text: 'SEGRETO10' },
    } as unknown as typeof e.request;
    e.response = {
      ...e.response,
      headers: [{ name: 'Set-Cookie', value: 'SEGRETO11' }, { name: 'Location', value: '/n?password=SEGRETO12' }],
      redirectURL: '/n?password=SEGRETO12',
      content: { size: 3, mimeType: 'text/plain', text: 'SEGRETO13', encoding: 'base64' },
    } as unknown as typeof e.response;
    const out = sanitizeHar(har([e], { comment: 'SEGRETO14' }));
    expect(out.text).not.toContain('SEGRETO');
    expect(out.removed).toBeGreaterThan(8);
    const parsed = parseHar(out.text);
    expect(parsed.requests[0].url).toBe(`https://a.test/?token=${REDACTED}`);
    expect(parsed.requests[0].transferred).toBe(500);
    expect(JSON.parse(out.text).log.entries[0].request.headers).toEqual([{ name: ':path', value: `/?sid=${REDACTED}` }, { name: 'Accept', value: '*/*' }, { name: ':authority', value: 'a.test' }]);
  });

  it('ripulisce in fretta anche un testo lunghissimo senza separatori', () => {
    const long = 'a'.repeat(300_000);
    const t0 = performance.now();
    expect(redactText(`https://user:pw@example.com/?x=${long}`)).toBe(`https://REDACTED@example.com/?x=${long}`);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
