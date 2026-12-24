// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import {
  HTTP_HEADERS, HTTP_METHODS, MIME_TYPES, STATUS_CODES, cleanExtension, cleanMime,
  methodCacheKey, normalize, searchAll, searchHeaders, searchMethods, searchMime, searchStatus, statusCacheKey,
} from './http-reference';

/** Codici del registro IANA «HTTP Status Code Registry», più il 418 (riservato) e il 306 (non assegnato). */
const OFFICIAL = [
  100, 101, 102, 103,
  200, 201, 202, 203, 204, 205, 206, 207, 208, 226,
  300, 301, 302, 303, 304, 305, 306, 307, 308,
  400, 401, 402, 403, 404, 405, 406, 407, 408, 409, 410, 411, 412, 413, 414, 415, 416, 417, 418,
  421, 422, 423, 424, 425, 426, 428, 429, 431, 451,
  500, 501, 502, 503, 504, 505, 506, 507, 508, 510, 511,
];

describe('integrità dei codici di stato', () => {
  it('ci sono tutti i codici ufficiali e nient\'altro', () => {
    expect(STATUS_CODES.map((s) => s.code).sort((a, b) => a - b)).toEqual(OFFICIAL);
  });
  it('nessun duplicato di codice o di nome, in ordine crescente', () => {
    const codes = STATUS_CODES.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toEqual([...codes].sort((a, b) => a - b));
    const names = STATUS_CODES.map((s) => s.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
  it('testi in italiano e inglese, RFC e classe coerenti', () => {
    for (const s of STATUS_CODES) {
      for (const lang of ['it', 'en'] as const) {
        expect(s.meaning[lang].trim().length, `${s.code} meaning ${lang}`).toBeGreaterThan(10);
        expect(s.use[lang].trim().length, `${s.code} use ${lang}`).toBeGreaterThan(5);
      }
      expect(s.meaning.it).not.toBe(s.meaning.en);
      expect(s.rfc).toMatch(/^RFC \d{3,4}/);
      expect(s.code).toBeGreaterThanOrEqual(100);
      expect(s.code).toBeLessThan(600);
    }
  });
  it('i codici memorizzabili per impostazione predefinita sono quelli di RFC 9110', () => {
    const cacheable = STATUS_CODES.filter((s) => s.cache).map((s) => s.code);
    expect(cacheable).toEqual([200, 203, 204, 206, 300, 301, 308, 404, 405, 410, 414, 451, 501]);
  });
});

describe('integrità dei tipi MIME', () => {
  it('tipi ed estensioni unici, formato valido', () => {
    const types = MIME_TYPES.map((m) => m.type);
    expect(new Set(types).size).toBe(types.length);
    const exts = MIME_TYPES.flatMap((m) => m.ext);
    expect(new Set(exts).size).toBe(exts.length);
    for (const m of MIME_TYPES) {
      expect(m.type).toMatch(/^[a-z]+\/[a-z0-9.+-]+$/);
      for (const e of m.ext) expect(e).toMatch(/^[a-z0-9]+$/);
      expect(m.desc.it.length).toBeGreaterThan(3);
      expect(m.desc.en.length).toBeGreaterThan(3);
    }
  });
  it('contiene i tipi più comuni', () => {
    for (const t of ['text/html', 'application/json', 'image/png', 'image/jpeg', 'application/pdf', 'application/zip', 'video/mp4', 'font/woff2', 'multipart/form-data']) {
      expect(MIME_TYPES.some((m) => m.type === t), t).toBe(true);
    }
  });
});

describe('integrità delle intestazioni e dei metodi', () => {
  it('nomi unici (senza distinguere maiuscole), testi in due lingue', () => {
    const names = HTTP_HEADERS.map((h) => h.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const h of HTTP_HEADERS) {
      expect(h.name).toMatch(/^[A-Za-z][A-Za-z0-9-]*$/);
      expect(h.desc.it.length).toBeGreaterThan(10);
      expect(h.desc.en.length).toBeGreaterThan(10);
      expect(['request', 'response', 'both']).toContain(h.kind);
    }
  });
  it('contiene le intestazioni di base', () => {
    for (const n of ['Content-Type', 'Cache-Control', 'Authorization', 'Set-Cookie', 'Location', 'ETag', 'Access-Control-Allow-Origin', 'Content-Security-Policy']) {
      expect(HTTP_HEADERS.some((h) => h.name === n), n).toBe(true);
    }
  });
  it('i nove metodi di RFC 9110 e RFC 5789, con le proprietà note', () => {
    expect(HTTP_METHODS.map((m) => m.name)).toEqual(['GET', 'HEAD', 'POST', 'PUT', 'DELETE', 'CONNECT', 'OPTIONS', 'TRACE', 'PATCH']);
    const by = Object.fromEntries(HTTP_METHODS.map((m) => [m.name, m]));
    expect(by['GET']).toMatchObject({ safe: true, idempotent: true });
    expect(by['PUT']).toMatchObject({ safe: false, idempotent: true });
    expect(by['DELETE']).toMatchObject({ safe: false, idempotent: true });
    expect(by['POST']).toMatchObject({ safe: false, idempotent: false });
    expect(by['PATCH']).toMatchObject({ safe: false, idempotent: false });
    for (const m of HTTP_METHODS) if (m.safe) expect(m.idempotent, m.name).toBe(true);
  });
});

describe('ricerca', () => {
  it('normalizza maiuscole e accenti', () => {
    expect(normalize('È Così')).toBe('e cosi');
  });
  it('query vuota: tutto', () => {
    const r = searchAll('   ');
    expect(r.status.length).toBe(STATUS_CODES.length);
    expect(r.mime.length).toBe(MIME_TYPES.length);
    expect(r.headers.length).toBe(HTTP_HEADERS.length);
    expect(r.methods.length).toBe(HTTP_METHODS.length);
  });
  it('codice esatto, prefisso e classe', () => {
    expect(searchStatus('404').map((s) => s.code)).toEqual([404]);
    expect(searchStatus('50').map((s) => s.code)).toEqual([500, 501, 502, 503, 504, 505, 506, 507, 508]);
    expect(searchStatus('4xx').every((s) => s.code >= 400 && s.code < 500)).toBe(true);
    expect(searchStatus('3XX').length).toBe(STATUS_CODES.filter((s) => s.code >= 300 && s.code < 400).length);
  });
  it('per nome e per descrizione in entrambe le lingue', () => {
    expect(searchStatus('not found').map((s) => s.code)).toContain(404);
    expect(searchStatus('teiera').map((s) => s.code)).toEqual([418]);
    expect(searchStatus('teapot').map((s) => s.code)).toEqual([418]);
    expect(searchStatus('reindirizzamento permanente').map((s) => s.code)).toContain(308);
    expect(searchStatus('rate limiting').map((s) => s.code)).toContain(429);
  });
  it('più parole devono comparire tutte; accenti ignorati', () => {
    expect(searchStatus('redirect permanent').map((s) => s.code)).toContain(308);
    expect(searchStatus('redirect zzzz')).toEqual([]);
    expect(searchStatus('e cosi').length).toBe(searchStatus('È COSÌ').length);
  });
  it('RFC cercata per numero', () => {
    expect(searchStatus('6585').map((s) => s.code)).toEqual([428, 429, 431, 511]);
  });
  it('MIME: estensione → tipo e tipo → estensione, con o senza punto', () => {
    expect(searchMime('.png')[0].type).toBe('image/png');
    expect(searchMime('png')[0].type).toBe('image/png');
    expect(searchMime('*.JPG')[0].type).toBe('image/jpeg');
    expect(searchMime('image/jpeg')[0].ext).toEqual(['jpg', 'jpeg']);
    expect(searchMime('image/').every((m) => m.type.startsWith('image/'))).toBe(true);
    expect(searchMime('js')[0].type).toBe('text/javascript');
    expect(searchMime('pdf')[0].type).toBe('application/pdf');
    expect(searchMime('qqqq')).toEqual([]);
  });
  it('MIME: ricerca per descrizione', () => {
    expect(searchMime('foglio excel').map((m) => m.type)).toContain('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    expect(searchMime('spreadsheet').length).toBeGreaterThan(1);
  });
  it('helper di conversione', () => {
    expect(cleanExtension('*.Tar')).toBe('tar');
    expect(cleanMime(' application/JSON ;q=1')).toBe('application/json');
  });
  it('intestazioni: nome esatto prima, poi descrizione', () => {
    expect(searchHeaders('etag')[0].name).toBe('ETag');
    expect(searchHeaders('content-type')[0].name).toBe('Content-Type');
    expect(searchHeaders('cookie').map((h) => h.name)).toEqual(expect.arrayContaining(['Cookie', 'Set-Cookie']));
    expect(searchHeaders('clickjacking').map((h) => h.name)).toContain('X-Frame-Options');
    expect(searchHeaders('nessunaparolaesistente')).toEqual([]);
  });
  it('metodi: per nome e per proprietà', () => {
    expect(searchMethods('put').map((m) => m.name)).toEqual(['PUT']);
    expect(searchMethods('idempotente').map((m) => m.name)).toEqual(expect.arrayContaining(['GET', 'PUT', 'DELETE']));
    expect(searchMethods('idempotente').map((m) => m.name)).not.toContain('POST');
  });
});

describe('ricerca «redirect»', () => {
  it('trova tutti i codici di reindirizzamento', () => {
    for (const q of ['redirect', 'reindirizzamento']) expect(searchStatus(q).map((s) => s.code)).toEqual(expect.arrayContaining([301, 302, 303, 307, 308]));
  });
});

describe('correzioni di revisione', () => {
  const cache = (code: number) => statusCacheKey(STATUS_CODES.find((s) => s.code === code)!);
  const method = (name: string) => methodCacheKey(HTTP_METHODS.find((m) => m.name === name)!);

  it('le risposte che non si possono memorizzare non dicono «con intestazioni»', () => {
    for (const code of [100, 103, 428, 429, 431, 511]) expect(cache(code), String(code)).toBe('htr.cache.never');
    expect(cache(200)).toBe('htr.cache.yes');
    expect(cache(302)).toBe('htr.cache.no');
  });

  it('metodi: PUT e DELETE mai in cache, POST e PATCH solo con freschezza esplicita (RFC 9110, RFC 5789)', () => {
    for (const n of ['PUT', 'DELETE', 'CONNECT', 'OPTIONS', 'TRACE']) expect(method(n), n).toBe('htr.cache.never');
    expect(method('POST')).toBe('htr.cache.rare');
    expect(method('PATCH')).toBe('htr.cache.rare');
    expect(method('GET')).toBe('htr.cache.yes');
  });

  it('un Content-Type con parametri trova il tipo', () => {
    expect(searchMime('Text/HTML; charset=utf-8')[0].type).toBe('text/html');
  });
});
