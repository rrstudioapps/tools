// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  analyze, classifyAgent, compileFilter, consume, createStats, filterProblems, formatBytes, parseLine, parseStatusFilter, pathOf,
  summarize, trimToLastNewline, MAX_LINE_LENGTH,
} from './access-log-analyzer';

const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const GOOGLEBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const combined = (ip: string, path: string, status: number, bytes: number, ua = CHROME, hour = '13', method = 'GET') =>
  `${ip} - - [10/Oct/2026:${hour}:55:36 +0200] "${method} ${path} HTTP/1.1" ${status} ${bytes} "-" "${ua}"`;

describe('parseLine', () => {
  it('legge il formato combined', () => {
    const e = parseLine(combined('1.2.3.4', '/a?x=1', 200, 512))!;
    expect(e).toMatchObject({ ip: '1.2.3.4', method: 'GET', target: '/a?x=1', status: 200, bytes: 512, hour: 13, format: 'combined', agent: CHROME });
  });
  it('legge il formato common', () => {
    const e = parseLine('127.0.0.1 - frank [10/Oct/2000:13:55:36 -0700] "GET /apache_pb.gif HTTP/1.0" 200 2326')!;
    expect(e.format).toBe('common');
    expect(e.agent).toBeNull();
    expect(e.bytes).toBe(2326);
  });
  it('accetta byte "-", IPv6 e campi extra di nginx dopo lo user-agent', () => {
    const e = parseLine('::1 - - [10/Oct/2026:00:00:01 +0000] "GET / HTTP/2.0" 304 - "-" "curl/8.0" "1.2.3.4" 0.012')!;
    expect(e.bytes).toBe(0);
    expect(e.ip).toBe('::1');
    expect(e.hour).toBe(0);
  });
  it('gestisce virgolette con escape nello user-agent e richieste anomale', () => {
    const e = parseLine('1.1.1.1 - - [10/Oct/2026:10:00:00 +0000] "\\x16\\x03\\x01" 400 150 "-" "a \\"b\\" c"')!;
    expect(e.method).toBe('-');
    expect(e.agent).toBe('a \\"b\\" c');
    expect(parseLine('1.1.1.1 - - [10/Oct/2026:10:00:00 +0000] "-" 408 0 "-" "-"')!.method).toBe('-');
  });
  it('rifiuta righe non valide', () => {
    expect(parseLine('')).toBeNull();
    expect(parseLine('hello world')).toBeNull();
    expect(parseLine('1.1.1.1 - - [data sbagliata] "GET / HTTP/1.1" 200 1')).toBeNull();
    expect(parseLine('1.1.1.1 - - [10/Oct/2026:25:00:00 +0000] "GET / HTTP/1.1" 200 1')).toBeNull();
    expect(parseLine('1.1.1.1 - - [10/Oct/2026:10:00:00 +0000] "GET / HTTP/1.1" 999 1')).toBeNull();
    expect(parseLine('1.1.1.1 - - [10/Oct/2026:10:00:00 +0000] "GET / HTTP/1.1" 200')).toBeNull();
    expect(parseLine('x'.repeat(MAX_LINE_LENGTH + 1))).toBeNull();
  });
});

describe('classifyAgent', () => {
  it('riconosce i bot prima del browser (Googlebot contiene Chrome/Safari)', () => {
    expect(classifyAgent(GOOGLEBOT)).toEqual({ label: 'Googlebot', kind: 'bot' });
    expect(classifyAgent('Mozilla/5.0 AppleWebKit/537.36 (compatible; GPTBot/1.0)').label).toBe('OpenAI');
    expect(classifyAgent('Mozilla/5.0 (compatible; bingbot/2.0)').label).toBe('Bingbot');
  });
  it('browser e strumenti', () => {
    expect(classifyAgent(CHROME).label).toBe('Chrome');
    expect(classifyAgent(CHROME + ' Edg/120.0').label).toBe('Edge');
    expect(classifyAgent('Mozilla/5.0 (Macintosh) AppleWebKit/605 Version/17 Safari/605').label).toBe('Safari');
    expect(classifyAgent('Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/121.0').label).toBe('Firefox');
    expect(classifyAgent('curl/8.4.0')).toEqual({ label: 'curl', kind: 'tool' });
    expect(classifyAgent('python-requests/2.31')).toEqual({ label: 'Python', kind: 'tool' });
  });
  it('vuoti, generici e sconosciuti', () => {
    expect(classifyAgent(null).label).toBe('~empty');
    expect(classifyAgent('  ').label).toBe('~empty');
    expect(classifyAgent('MyCrawler/1.0').label).toBe('~otherbot');
    expect(classifyAgent('qualcosa').label).toBe('~other');
  });
});

describe('filtri', () => {
  const e = parseLine(combined('192.168.1.5', '/api/users?id=4', 404, 10))!;
  it('stato: codice, classe, intervallo, più valori', () => {
    expect(compileFilter({ status: '404', ip: '', path: '' })(e)).toBe(true);
    expect(compileFilter({ status: '4xx', ip: '', path: '' })(e)).toBe(true);
    expect(compileFilter({ status: '5XX, 200', ip: '', path: '' })(e)).toBe(false);
    expect(compileFilter({ status: '400-410', ip: '', path: '' })(e)).toBe(true);
  });
  it('un filtro di stato interamente non valido non lascia passare nulla ma viene segnalato', () => {
    const f = { status: 'abc 404x', ip: '', path: '' };
    expect(filterProblems(f)).toEqual(['abc', '404x']);
    expect(compileFilter(f)(e)).toBe(false);
    expect(parseStatusFilter('500-400').bad).toEqual(['500-400']);
  });
  it('IP esatto o con prefisso, percorso come sottostringa (anche nella query)', () => {
    expect(compileFilter({ status: '', ip: '192.168.1.5', path: '' })(e)).toBe(true);
    expect(compileFilter({ status: '', ip: '192.168.1', path: '' })(e)).toBe(false);
    expect(compileFilter({ status: '', ip: '10.0.*, 192.168.*', path: '' })(e)).toBe(true);
    expect(compileFilter({ status: '', ip: '', path: '/api' })(e)).toBe(true);
    expect(compileFilter({ status: '', ip: '', path: 'id=4' })(e)).toBe(true);
    expect(compileFilter({ status: '', ip: '', path: '/admin' })(e)).toBe(false);
  });
});

describe('analyze', () => {
  const log = [
    combined('1.1.1.1', '/', 200, 100),
    combined('1.1.1.1', '/about?x=1', 200, 50, CHROME, '14'),
    combined('2.2.2.2', '/about?x=2', 404, 20, GOOGLEBOT, '14'),
    combined('2.2.2.2', '/form', 500, 0, 'curl/8', '23', 'POST'),
    'riga rotta',
    '',
    '127.0.0.1 - - [10/Oct/2026:03:00:00 +0000] "GET /old HTTP/1.1" 301 5',
  ].join('\r\n');

  it('conta richieste, IP, byte, classi, metodi, ore', () => {
    const s = analyze(log);
    expect(s).toMatchObject({ lines: 6, valid: 5, invalid: 1, matched: 5, bytes: 175, uniqueIps: 3, format: 'mixed', botRequests: 1 });
    expect(s.classes.map((c) => c.count)).toEqual([0, 2, 1, 1, 1]);
    expect(s.methods).toEqual([{ key: 'GET', count: 4 }, { key: 'POST', count: 1 }]);
    expect(s.hours[14]).toBe(2);
    expect(s.hours[3]).toBe(1);
    expect(s.hours.reduce((a, b) => a + b, 0)).toBe(5);
  });
  it('raggruppa gli URL senza query e ordina per frequenza', () => {
    const s = analyze(log);
    expect(s.topUrls[0]).toEqual({ key: '/about', count: 2 });
    expect(s.topIps[0].count).toBe(2);
  });
  it('riporta le righe non valide con numero di riga', () => {
    expect(analyze(log).invalidSamples).toEqual([{ line: 5, text: 'riga rotta' }]);
  });
  it('il filtro restringe le statistiche ma non il conteggio delle righe valide', () => {
    const s = analyze(log, { status: '4xx,5xx', ip: '', path: '' });
    expect(s.matched).toBe(2);
    expect(s.valid).toBe(5);
    expect(s.uniqueIps).toBe(1);
  });
  it('testo vuoto o solo spazi', () => {
    expect(analyze('')).toMatchObject({ lines: 0, matched: 0, format: 'none' });
    expect(analyze('\n  \n').lines).toBe(0);
  });
  it('rispetta topN', () => {
    const many = Array.from({ length: 30 }, (_, i) => combined('1.1.1.1', '/p' + i, 200, 1)).join('\n');
    expect(analyze(many, undefined, 5).topUrls).toHaveLength(5);
  });
});

describe('consume a blocchi', () => {
  it('arriva allo stesso risultato leggendo poche righe alla volta', () => {
    const text = Array.from({ length: 25 }, (_, i) => combined('9.9.9.' + (i % 5), '/x', 200, 1)).join('\n') + '\nrotta';
    const st = createStats();
    const test = compileFilter({ status: '', ip: '', path: '' });
    let pos = 0;
    let steps = 0;
    while (pos < text.length) {
      pos = consume(st, text, pos, 7, test);
      steps++;
    }
    expect(steps).toBe(4);
    const s = summarize(st, 10);
    expect(s.valid).toBe(25);
    expect(s.invalid).toBe(1);
    expect(s.uniqueIps).toBe(5);
  });
});

describe('utilità', () => {
  it('pathOf', () => {
    expect(pathOf('/a/b?x=1')).toBe('/a/b');
    expect(pathOf('?x=1')).toBe('/');
    expect(pathOf('/a#f')).toBe('/a');
  });
  it('trimToLastNewline', () => {
    expect(trimToLastNewline('a\nb\nmezza')).toBe('a\nb\n');
    expect(trimToLastNewline('senza')).toBe('senza');
  });
  it('formatBytes', () => {
    expect(formatBytes(0, 'en')).toBe('0 B');
    expect(formatBytes(1536, 'en')).toBe('1.5 KB');
    expect(formatBytes(50 * 1024 * 1024, 'en')).toBe('50 MB');
  });
});
