// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_LINES, analyzeLines, countBy, extractUa, formatPct, label, parseUserAgent, rowsToTsv, type DeviceType } from './user-agent-parser';

interface Case {
  id: string;
  ua: string;
  browser: string;
  engine: string;
  os: string;
  device: DeviceType;
  bot?: string;
}

const CASES: Case[] = [
  { id: 'chrome-win', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', browser: 'Chrome 120.0.0.0', engine: 'Blink 120.0.0.0', os: 'Windows 10/11', device: 'desktop' },
  { id: 'edge-win', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.2210.91', browser: 'Edge 120.0.2210.91', engine: 'Blink 120.0.0.0', os: 'Windows 10/11', device: 'desktop' },
  { id: 'firefox-win', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0', browser: 'Firefox 121.0', engine: 'Gecko 121.0', os: 'Windows 10/11', device: 'desktop' },
  { id: 'firefox-linux', ua: 'Mozilla/5.0 (X11; Linux x86_64; rv:109.0) Gecko/20100101 Firefox/115.0', browser: 'Firefox 115.0', engine: 'Gecko 109.0', os: 'Linux', device: 'desktop' },
  { id: 'firefox-ubuntu', ua: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0', browser: 'Firefox 121.0', engine: 'Gecko 121.0', os: 'Linux', device: 'desktop' },
  { id: 'firefox-mac', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:121.0) Gecko/20100101 Firefox/121.0', browser: 'Firefox 121.0', engine: 'Gecko 121.0', os: 'macOS 10.15', device: 'desktop' },
  { id: 'safari-mac', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15', browser: 'Safari 17.2', engine: 'WebKit 605.1.15', os: 'macOS 10.15.7', device: 'desktop' },
  { id: 'chrome-mac', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36', browser: 'Chrome 119.0.0.0', engine: 'Blink 119.0.0.0', os: 'macOS 10.15.7', device: 'desktop' },
  { id: 'safari-iphone', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1', browser: 'Safari 17.2', engine: 'WebKit 605.1.15', os: 'iOS 17.2', device: 'mobile' },
  { id: 'chrome-ios', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1', browser: 'Chrome 120.0.6099.119', engine: 'WebKit 605.1.15', os: 'iOS 17.1', device: 'mobile' },
  { id: 'firefox-ios', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/120.0 Mobile/15E148 Safari/605.1.15', browser: 'Firefox 120.0', engine: 'WebKit 605.1.15', os: 'iOS 16.6', device: 'mobile' },
  { id: 'edge-ios', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/120.0.2210.126 Mobile/15E148 Safari/605.1.15', browser: 'Edge 120.0.2210.126', engine: 'WebKit 605.1.15', os: 'iOS 17.2', device: 'mobile' },
  { id: 'safari-ipad', ua: 'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1', browser: 'Safari 16.6', engine: 'WebKit 605.1.15', os: 'iPadOS 16.6', device: 'tablet' },
  { id: 'chrome-android', ua: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.144 Mobile Safari/537.36', browser: 'Chrome 120.0.6099.144', engine: 'Blink 120.0.6099.144', os: 'Android 13', device: 'mobile' },
  { id: 'chrome-android-tablet', ua: 'Mozilla/5.0 (Linux; Android 12; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36', browser: 'Chrome 119.0.0.0', engine: 'Blink 119.0.0.0', os: 'Android 12', device: 'tablet' },
  { id: 'samsung', ua: 'Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36', browser: 'Samsung Internet 23.0', engine: 'Blink 115.0.0.0', os: 'Android 13', device: 'mobile' },
  { id: 'firefox-android', ua: 'Mozilla/5.0 (Android 14; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0', browser: 'Firefox 121.0', engine: 'Gecko 121.0', os: 'Android 14', device: 'mobile' },
  { id: 'webview', ua: 'Mozilla/5.0 (Linux; Android 11; Pixel 5 Build/RQ3A.210805.001.A1; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.144 Mobile Safari/537.36', browser: 'Chrome WebView 120.0.6099.144', engine: 'Blink 120.0.6099.144', os: 'Android 11', device: 'mobile' },
  { id: 'opera', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0', browser: 'Opera 106.0.0.0', engine: 'Blink 120.0.0.0', os: 'Windows 10/11', device: 'desktop' },
  { id: 'vivaldi', ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Vivaldi/6.5.3206.55', browser: 'Vivaldi 6.5.3206.55', engine: 'Blink 120.0.0.0', os: 'Linux', device: 'desktop' },
  { id: 'yandex', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 YaBrowser/23.11.0 Yowser/2.5 Safari/537.36', browser: 'Yandex Browser 23.11.0', engine: 'Blink 120.0.0.0', os: 'Windows 10/11', device: 'desktop' },
  { id: 'chromeos', ua: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', browser: 'Chrome 120.0.0.0', engine: 'Blink 120.0.0.0', os: 'ChromeOS', device: 'desktop' },
  { id: 'chrome-linux', ua: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', browser: 'Chrome 120.0.0.0', engine: 'Blink 120.0.0.0', os: 'Linux', device: 'desktop' },
  { id: 'chrome-win7', ua: 'Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36', browser: 'Chrome 109.0.0.0', engine: 'Blink 109.0.0.0', os: 'Windows 7', device: 'desktop' },
  { id: 'ie11', ua: 'Mozilla/5.0 (Windows NT 10.0; WOW64; Trident/7.0; rv:11.0) like Gecko', browser: 'Internet Explorer 11.0', engine: 'Trident 7.0', os: 'Windows 10/11', device: 'desktop' },
  { id: 'ie10', ua: 'Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.2; Trident/6.0)', browser: 'Internet Explorer 10.0', engine: 'Trident 6.0', os: 'Windows 8', device: 'desktop' },
  { id: 'edge-legacy', ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.102 Safari/537.36 Edge/18.19582', browser: 'Edge 18.19582', engine: 'EdgeHTML 18.19582', os: 'Windows 10/11', device: 'desktop' },
  { id: 'googlebot', ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', browser: '', engine: '', os: '', device: 'bot', bot: 'Googlebot' },
  { id: 'googlebot-mobile', ua: 'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.71 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', browser: 'Chrome 120.0.6099.71', engine: 'Blink 120.0.6099.71', os: 'Android 6.0.1', device: 'bot', bot: 'Googlebot' },
  { id: 'bingbot', ua: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)', browser: '', engine: '', os: '', device: 'bot', bot: 'bingbot' },
  { id: 'duckduckbot', ua: 'DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)', browser: '', engine: '', os: '', device: 'bot', bot: 'DuckDuckBot' },
  { id: 'facebook', ua: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', browser: '', engine: '', os: '', device: 'bot', bot: 'facebookexternalhit' },
  { id: 'gptbot', ua: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.0; +https://openai.com/gptbot', browser: '', engine: 'WebKit 537.36', os: '', device: 'bot', bot: 'GPTBot' },
  { id: 'curl', ua: 'curl/8.4.0', browser: '', engine: '', os: '', device: 'bot', bot: 'curl' },
  { id: 'smart-tv', ua: 'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.0) AppleWebKit/537.36 (KHTML, like Gecko) 76.0.3809.146/6.0 TV Safari/537.36', browser: '', engine: 'WebKit 537.36', os: 'Tizen 6.0', device: 'tv' },
];

describe('parseUserAgent: UA reali', () => {
  it('ha almeno 25 casi', () => {
    expect(CASES.length).toBeGreaterThanOrEqual(25);
  });
  for (const c of CASES) {
    it(c.id, () => {
      const p = parseUserAgent(c.ua);
      expect(label(p.browser)).toBe(c.browser);
      expect(label(p.engine)).toBe(c.engine);
      expect(label(p.os)).toBe(c.os);
      expect(p.device).toBe(c.device);
      expect(p.bot).toBe(c.bot ?? null);
    });
  }
});

describe('parseUserAgent: casi particolari', () => {
  it('stringa vuota o senza senso: sconosciuto, senza errori', () => {
    const p = parseUserAgent('');
    expect(p).toEqual({ browser: null, engine: null, os: null, device: 'unknown', bot: null, notes: [] });
    expect(parseUserAgent('qualcosa di strano').device).toBe('unknown');
  });
  it('bot generico non in elenco', () => {
    expect(parseUserAgent('Mozilla/5.0 (compatible; MyCoolCrawler/1.0)').bot).toBe('MyCoolCrawler');
  });
  it('un browser normale non è un bot', () => {
    expect(parseUserAgent(CASES[0].ua).bot).toBeNull();
  });
  it('iPad che finge di essere un Mac: si riconosce solo con i punti di contatto', () => {
    const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15';
    expect(parseUserAgent(mac).os?.name).toBe('macOS');
    expect(parseUserAgent(mac).notes).toContain('macSafari');
    const touch = parseUserAgent(mac, { touchPoints: 5 });
    expect(touch.os?.name).toBe('iPadOS');
    expect(touch.device).toBe('tablet');
    expect(parseUserAgent(mac, { touchPoints: 0 }).device).toBe('desktop');
  });
  it('note: Brave non rilevabile, Windows 10/11, UA ridotto', () => {
    const p = parseUserAgent(CASES[0].ua);
    expect(p.notes).toEqual(expect.arrayContaining(['brave', 'win', 'reduced']));
    expect(parseUserAgent(CASES[2].ua).notes).toEqual(['win']);
  });
  it('limita la lunghezza di un UA enorme', () => {
    expect(() => parseUserAgent('Mozilla/5.0 '.repeat(100_000))).not.toThrow();
  });
});

describe('extractUa', () => {
  it('riga di log combined: ultimo campo tra virgolette', () => {
    const line = '203.0.113.9 - - [10/Oct/2026:13:55:36 +0000] "GET /a HTTP/1.1" 200 2326 "https://example.com/" "Mozilla/5.0 (X11; Linux x86_64; rv:109.0) Gecko/20100101 Firefox/115.0"';
    expect(extractUa(line)).toBe('Mozilla/5.0 (X11; Linux x86_64; rv:109.0) Gecko/20100101 Firefox/115.0');
  });
  it('ignora il trattino dei log e toglie "User-Agent:"', () => {
    expect(extractUa('1.2.3.4 "GET / HTTP/1.1" 200 "-" "-"')).toBe('');
    expect(extractUa('User-Agent: curl/8.4.0')).toBe('curl/8.4.0');
    expect(extractUa('  curl/8.4.0  ')).toBe('curl/8.4.0');
  });
});

describe('analyzeLines e countBy', () => {
  const text = [CASES[0].ua, '', CASES[1].ua, CASES[0].ua, CASES[8].ua, CASES[27].ua].join('\n');
  it('salta le righe vuote e conserva il numero di riga', () => {
    const a = analyzeLines(text);
    expect(a.rows.map((r) => r.line)).toEqual([1, 3, 4, 5, 6]);
    expect(a.truncated).toBe(false);
  });
  it('conteggi per browser, OS, dispositivo e bot', () => {
    const { rows } = analyzeLines(text);
    expect(countBy(rows, 'browser')[0]).toEqual({ name: 'Chrome', n: 2, pct: 40 });
    expect(countBy(rows, 'os').find((c) => c.name === 'Windows')?.n).toBe(3);
    expect(countBy(rows, 'device').find((c) => c.name === 'desktop')?.n).toBe(3);
    expect(countBy(rows, 'bot')).toEqual([{ name: 'Googlebot', n: 1, pct: 100 }]);
    expect(countBy(rows, 'browser').find((c) => c.name === '')?.n).toBe(1);
  });
  it('conteggio con versione maggiore', () => {
    const { rows } = analyzeLines(text);
    expect(countBy(rows, 'browser', true).map((c) => c.name)).toContain('Chrome 120');
  });
  it('limite di righe', () => {
    const many = Array.from({ length: MAX_LINES + 10 }, () => 'curl/8.4.0').join('\n');
    const a = analyzeLines(many);
    expect(a.rows.length).toBe(MAX_LINES);
    expect(a.truncated).toBe(true);
  });
  it('testo vuoto', () => {
    expect(analyzeLines('  \n\n').rows).toEqual([]);
    expect(countBy([], 'os')).toEqual([]);
  });
  it('TSV con intestazione e senza tabulazioni negli UA', () => {
    const tsv = rowsToTsv(analyzeLines('curl/8.4.0\tx').rows).split('\n');
    expect(tsv[0].split('\t')).toHaveLength(7);
    expect(tsv[1].split('\t')).toHaveLength(7);
  });
});

describe('correzioni di revisione', () => {
  it('i telefoni CUBOT non sono bot', () => {
    const p = parseUserAgent('Mozilla/5.0 (Linux; Android 9; CUBOT P20) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.99 Mobile Safari/537.36');
    expect(p.bot).toBeNull();
    expect(p.device).toBe('mobile');
  });

  it('valori fissi degli UA ridotti segnalati e non spacciati per veri', () => {
    const android = parseUserAgent('Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36');
    expect(label(android.os)).toBe('Android');
    expect(android.notes).toContain('androidFrozen');
    const ios = parseUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1');
    expect(ios.notes).toContain('iosFrozen');
    expect(parseUserAgent(CASES[6].ua).notes).toContain('macFrozen');
  });

  it('HeadlessChrome usa Blink; Opera Presto ha la versione in Version/', () => {
    const h = parseUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/120.0.0.0 Safari/537.36');
    expect(label(h.engine)).toBe('Blink 120.0.0.0');
    expect(h.browser?.name).toBe('Chrome');
    expect(label(parseUserAgent('Opera/9.80 (Windows NT 6.1; WOW64) Presto/2.12.388 Version/12.16').browser)).toBe('Opera 12.16');
  });

  it('righe di log senza user-agent: saltate, mai richiesta o provenienza', () => {
    expect(extractUa('1.2.3.4 - - [x] "GET / HTTP/1.1" 200 12 "https://a.example/" "-"')).toBe('');
    expect(extractUa('1.2.3.4 - - [x] "GET / HTTP/1.1" 200 12')).toBe('');
    expect(extractUa('1.2.3.4 - - [x] "GET / HTTP/1.1" 200 12 "-" "curl/8.4.0" "10.0.0.1"')).toBe('curl/8.4.0');
  });

  it('TSV e percentuali nella lingua della pagina', () => {
    const tsv = rowsToTsv(analyzeLines('curl/8.4.0').rows, ['#', 'B', 'M', 'S', 'Dispositivo', 'Bot', 'UA'], () => 'Bot').split('\n');
    expect(tsv[0]).toContain('Dispositivo');
    expect(tsv[1].split('\t')[4]).toBe('Bot');
    expect(formatPct(33.3, 'it')).toBe('33,3');
    expect(formatPct(33.3, 'en')).toBe('33.3');
  });
});
