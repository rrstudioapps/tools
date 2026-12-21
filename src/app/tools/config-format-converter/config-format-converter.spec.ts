// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  ConfigError, DEFAULT_OPTIONS, convertConfig, formatFromFileName, inferScalar, offsetOfLine, parseConfig, writeConfig,
  type Format, type Options,
} from './config-format-converter';

const opts = (o: Partial<Options> = {}): Options => ({ ...DEFAULT_OPTIONS, ...o });
const parse = (f: Format, t: string, o: Partial<Options> = {}): unknown => parseConfig(f, t, opts(o));
const err = (f: Format, t: string, o: Partial<Options> = {}): ConfigError => {
  try {
    parseConfig(f, t, opts(o));
  } catch (e) {
    if (e instanceof ConfigError) return e;
    throw e;
  }
  throw new Error('nessun errore');
};

describe('formatFromFileName', () => {
  it('riconosce le estensioni e i nomi .env', () => {
    expect(formatFromFileName('a.json')).toBe('json');
    expect(formatFromFileName('Cargo.TOML')).toBe('toml');
    expect(formatFromFileName('app.properties')).toBe('properties');
    expect(formatFromFileName('php.ini')).toBe('ini');
    expect(formatFromFileName('.env')).toBe('env');
    expect(formatFromFileName('.env.production')).toBe('env');
    expect(formatFromFileName('prod.env')).toBe('env');
    expect(formatFromFileName('nota.txt')).toBeNull();
  });
});

describe('inferScalar', () => {
  it('booleani e numeri semplici, il resto resta testo', () => {
    expect(inferScalar('true')).toBe(true);
    expect(inferScalar('False')).toBe(false);
    expect(inferScalar('42')).toBe(42);
    expect(inferScalar('-1.5')).toBe(-1.5);
    expect(inferScalar('007')).toBe('007');
    expect(inferScalar('1.0')).toBe('1.0');
    expect(inferScalar('1e5')).toBe('1e5');
    expect(inferScalar('')).toBe('');
    expect(inferScalar('99999999999999999999')).toBe('99999999999999999999');
  });
});

describe('TOML lettura', () => {
  it('chiavi, tabelle, tabelle annidate e punteggiate', () => {
    const v = parse('toml', 'title = "x"\n[a]\nb = 1\n[a.c]\nd = true\n[e.f]\ng.h = 2\n"quo ted" = 3\n');
    expect(v).toEqual({ title: 'x', a: { b: 1, c: { d: true } }, e: { f: { g: { h: 2 }, 'quo ted': 3 } } });
  });
  it('array di tabelle con sotto-tabelle', () => {
    const v = parse('toml', '[[p]]\nname = "a"\n[p.x]\nk = 1\n[[p]]\nname = "b"\n');
    expect(v).toEqual({ p: [{ name: 'a', x: { k: 1 } }, { name: 'b' }] });
  });
  it('stringhe base con escape, letterali e multilinea', () => {
    const v = parse(
      'toml',
      'a = "t\\tq\\"\\u00e9\\U0001F600"\nb = \'C:\\path\\n\'\nc = """\nuno\ndue \\\n   tre"""\nd = \'\'\'\nl1\nl2\'\'\'\ne = """virg"""""\n',
    ) as Record<string, string>;
    expect(v['a']).toBe('t\tq"é😀');
    expect(v['b']).toBe('C:\\path\\n');
    expect(v['c']).toBe('uno\ndue tre');
    expect(v['d']).toBe('l1\nl2');
    expect(v['e']).toBe('virg""');
  });
  it('interi (esadecimali, ottali, binari, underscore), float, inf e nan', () => {
    const v = parse('toml', 'a = 1_000\nb = 0xFF\nc = 0o17\nd = 0b101\ne = -5\nf = +3\ng = 1.5\nh = 1e3\ni = -2.5e-2\nj = inf\nk = -inf\nl = nan\nm = 6.02_2e2\n') as Record<string, number>;
    expect(v).toMatchObject({ a: 1000, b: 255, c: 15, d: 5, e: -5, f: 3, g: 1.5, h: 1000, i: -0.025, j: Infinity, k: -Infinity, m: 602.2 });
    expect(Number.isNaN(v['l'])).toBe(true);
  });
  it('date e ore restano stringhe', () => {
    const v = parse('toml', 'a = 1979-05-27T07:32:00Z\nb = 1979-05-27 07:32:00.5+01:00\nc = 1979-05-27\nd = 07:32:00\ne = 1979-05-27T07:32:00\n');
    expect(v).toEqual({ a: '1979-05-27T07:32:00Z', b: '1979-05-27 07:32:00.5+01:00', c: '1979-05-27', d: '07:32:00', e: '1979-05-27T07:32:00' });
  });
  it('array (anche su più righe con commenti, tipi misti) e inline table', () => {
    const v = parse('toml', 'a = [1, 2,\n  # c\n  3,\n]\nb = [ "x", 1, [true] ]\nc = { x = 1, y.z = "q", w = [1] }\nd = {}\ne = []\n');
    expect(v).toEqual({ a: [1, 2, 3], b: ['x', 1, [true]], c: { x: 1, y: { z: 'q' }, w: [1] }, d: {}, e: [] });
  });
  it('commenti, BOM e CRLF', () => {
    expect(parse('toml', '\ufeff# c\r\na = 1 # fine\r\n\r\n[t] # x\r\nb = "s#"\r\n')).toEqual({ a: 1, t: { b: 's#' } });
  });
  it('una tabella definita implicitamente si può definire dopo', () => {
    expect(parse('toml', '[a.b]\nx = 1\n[a]\ny = 2\n')).toEqual({ a: { b: { x: 1 }, y: 2 } });
  });
  it('chiave __proto__ è un dato normale', () => {
    const v = parse('toml', '"__proto__" = 1\n') as Record<string, number>;
    expect(Object.keys(v)).toEqual(['__proto__']);
    expect(({} as { polluted?: unknown }).polluted).toBeUndefined();
  });
  it('errori con numero di riga', () => {
    expect(err('toml', 'a = 1\nb = \n')).toMatchObject({ code: 'badValue', line: 2 });
    expect(err('toml', 'a = 1\na = 2\n')).toMatchObject({ code: 'dupKey', line: 2 });
    expect(err('toml', '[a]\nx=1\n[a]\n')).toMatchObject({ code: 'redefine', line: 3 });
    expect(err('toml', 'a = "x\nb = 1')).toMatchObject({ code: 'unterminatedString', line: 1 });
    expect(err('toml', '\n\na = "\\q"')).toMatchObject({ code: 'badEscape', line: 3 });
    expect(err('toml', 'a = 1 b = 2')).toMatchObject({ code: 'expectedNewline', line: 1 });
    expect(err('toml', 'a 1')).toMatchObject({ code: 'expectedEq', line: 1 });
    expect(err('toml', '\n[a')).toMatchObject({ code: 'unterminatedTable', line: 2 });
    expect(err('toml', 'a = [1, 2')).toMatchObject({ code: 'unterminatedArray' });
    expect(err('toml', 'a = { x = 1,\n y = 2 }')).toMatchObject({ code: 'unterminatedInline', line: 1 });
    expect(err('toml', 'a = 0123')).toMatchObject({ code: 'badValue' });
    expect(err('toml', 'a = 1979-13-01')).toMatchObject({ code: 'badDate' });
    expect(err('toml', 'a = 2023-02-30')).toMatchObject({ code: 'badDate' });
    expect(err('toml', 'a = 9223372036854775807')).toMatchObject({ code: 'intRange' });
    expect(err('toml', 'a = "\\ud800"')).toMatchObject({ code: 'badEscape' });
    expect(err('toml', 'a = "x\u0001"')).toMatchObject({ code: 'ctrl' });
    expect(err('toml', '= 1')).toMatchObject({ code: 'badKey', line: 1 });
  });
  it('le inline table e gli array statici non si estendono', () => {
    expect(err('toml', 'a = { x = 1 }\n[a.y]\n')).toMatchObject({ code: 'conflict', line: 2 });
    expect(err('toml', 'a = [1]\n[[a]]\n')).toMatchObject({ code: 'conflict' });
    expect(err('toml', 'a = { x = 1 }\na.y = 2\n')).toMatchObject({ code: 'dupKey' });
    expect(err('toml', 'a.b = 1\n[a]\n')).toMatchObject({ code: 'redefine' });
  });
});

describe('TOML scrittura', () => {
  it('chiavi semplici prima delle tabelle, array di tabelle, chiavi da virgolettare', () => {
    const text = writeConfig('toml', { name: 'x', 'a b': 1, t: { k: [1, 2] }, list: [{ n: 1 }, { n: 2 }], empty: {} });
    expect(text).toBe('name = "x"\n"a b" = 1\n\n[t]\nk = [1, 2]\n\n[empty]\n\n[[list]]\nn = 1\n\n[[list]]\nn = 2\n');
    expect(parse('toml', text)).toEqual({ name: 'x', 'a b': 1, t: { k: [1, 2] }, list: [{ n: 1 }, { n: 2 }], empty: {} });
  });
  it('escape delle stringhe e numeri speciali', () => {
    const text = writeConfig('toml', { s: 'a"b\\c\nd\u0001', i: Infinity, n: -Infinity, f: 1.5 });
    expect(text).toBe('s = "a\\"b\\\\c\\nd\\u0001"\ni = inf\nn = -inf\nf = 1.5\n');
  });
  it('array misti con oggetti usano le inline table', () => {
    const text = writeConfig('toml', { m: [1, { a: 1 }], z: [[{ k: 1 }]] });
    expect(text).toBe('m = [1, { a = 1 }]\nz = [[{ k = 1 }]]\n');
  });
  it('null e radice non oggetto sono errori chiari', () => {
    expect(() => writeConfig('toml', { a: { b: [1, null] } })).toThrow(expect.objectContaining({ code: 'tomlNull', param: 'a.b[1]' }));
    expect(() => writeConfig('toml', [1])).toThrow(expect.objectContaining({ code: 'rootObject' }));
  });
  it('oggetto vuoto in output', () => {
    expect(writeConfig('toml', {})).toBe('');
  });
});

describe('INI', () => {
  it('sezioni, commenti ; e #, chiavi prima della sezione, : come separatore', () => {
    const v = parse('ini', '; c\n# c2\nroot = 1\n[db]\nhost = localhost\nport: 5432 ; inline\n[ web ]\nname=a # nota\n');
    expect(v).toEqual({ root: 1, db: { host: 'localhost', port: 5432 }, web: { name: 'a' } });
  });
  it('valori con = e virgolette, virgolette mantengono i commenti e il tipo testo', () => {
    const v = parse('ini', 'url = http://h/?a=b&c=d\nq = "  spazi ; non commento  " ; commento\nn = "42"\ns = \'lit\\n\'\ne = "a\\"b\\\\c\\n"\nv =\n');
    expect(v).toEqual({ url: 'http://h/?a=b&c=d', q: '  spazi ; non commento  ', n: '42', s: 'lit\\n', e: 'a"b\\c\n', v: '' });
  });
  it('nest: sezioni con punti e indici diventano oggetti e array; senza nest restano chiavi', () => {
    const src = '[a.b]\nc = 1\nl[0] = x\nl[1] = y\n';
    expect(parse('ini', src)).toEqual({ a: { b: { c: 1, l: ['x', 'y'] } } });
    expect(parse('ini', src, { nest: false })).toEqual({ 'a.b': { c: 1, 'l[0]': 'x', 'l[1]': 'y' } });
  });
  it('types spento lascia stringhe; valori duplicati: vince l\'ultimo', () => {
    expect(parse('ini', 'a = 1\nb = true\na = 2\n', { types: false })).toEqual({ a: '2', b: 'true' });
  });
  it('BOM, CRLF e righe vuote', () => {
    expect(parse('ini', '\ufeff[s]\r\n\r\na=1\r\n')).toEqual({ s: { a: 1 } });
  });
  it('errori con riga', () => {
    expect(err('ini', 'a=1\nsolo testo')).toMatchObject({ code: 'noSeparator', line: 2 });
    expect(err('ini', '\n[aperta\n')).toMatchObject({ code: 'badSection', line: 2 });
    expect(err('ini', '[ ]')).toMatchObject({ code: 'badSection', line: 1 });
    expect(err('ini', 'a = "mai chiusa')).toMatchObject({ code: 'unterminatedQuote', line: 1 });
    expect(err('ini', 'a = "x" y')).toMatchObject({ code: 'junkAfterQuote', line: 1 });
    expect(err('ini', ' = 1')).toMatchObject({ code: 'badKey', line: 1 });
    expect(err('ini', 'a = 1\n[a]\nb = 2')).toMatchObject({ code: 'conflict', line: 3 });
  });
  it('scrittura: radice, sezioni annidate, array e virgolette quando servono', () => {
    const text = writeConfig('ini', { top: 1, db: { host: 'h', opts: { x: true }, list: [1, 2] }, q: { v: ' sp ', c: 'a ; b', n: '42', e: '' } });
    expect(text).toBe('top = 1\n\n[db]\nhost = h\nlist[0] = 1\nlist[1] = 2\n\n[db.opts]\nx = true\n\n[q]\nv = " sp "\nc = "a ; b"\nn = "42"\ne = \n');
  });
  it('scrittura: chiavi non valide e null con avviso', () => {
    expect(() => writeConfig('ini', { 'a=b': 1 })).toThrow(expect.objectContaining({ code: 'badKey' }));
    const w: { code: string; path: string }[] = [];
    expect(writeConfig('ini', { a: null, b: [] }, DEFAULT_OPTIONS, w as never)).toBe('a = \nb = \n');
    expect(w).toEqual([{ code: 'null', path: 'a' }, { code: 'empty', path: 'b' }]);
  });
});

describe('.properties', () => {
  it('separatori =, : e spazio, commenti # e !, spazi attorno', () => {
    const v = parse('properties', '# c\n! c2\na=1\nb : due\nc   tre\n  d =   x y  \ne\n', { types: false });
    expect(v).toEqual({ a: '1', b: 'due', c: 'tre', d: 'x y  ', e: '' });
  });
  it('continuazione di riga con spazi iniziali scartati; backslash doppio non continua', () => {
    const v = parse('properties', 'k = uno \\\n    due \\\n  tre\nz = fine\\\\\nw = 1\n', { types: false });
    expect(v).toEqual({ k: 'uno due tre', z: 'fine\\', w: '1' });
  });
  it('escape: \\n \\t \\uXXXX, coppie surrogate, chiave con = e spazio escapati', () => {
    const v = parse('properties', 'a = r1\\nr2\\tt\\u00e9\\ud83d\\ude00\nk\\ ey\\=x = v\nunknown = \\q\n', { types: false, nest: false });
    expect(v).toEqual({ a: 'r1\nr2\tté😀', 'k ey=x': 'v', unknown: 'q' });
  });
  it('valore con = e :', () => {
    expect(parse('properties', 'url=jdbc:mysql://h:3306/db?a=b\n', { types: false })).toEqual({ url: 'jdbc:mysql://h:3306/db?a=b' });
  });
  it('nest: chiavi puntate e indici; senza nest restano piatte', () => {
    const src = 'server.host=h\nserver.ports[0]=80\nserver.ports[1]=443\nitems.0=a\nitems.1=b\n';
    expect(parse('properties', src)).toEqual({ server: { host: 'h', ports: [80, 443] }, items: ['a', 'b'] });
    expect(Object.keys(parse('properties', src, { nest: false }) as object)).toEqual(['server.host', 'server.ports[0]', 'server.ports[1]', 'items.0', 'items.1']);
  });
  it('errori: unicode incompleto, chiave vuota, conflitto', () => {
    expect(err('properties', 'a=1\nb=\\u12G4')).toMatchObject({ code: 'badUnicode', line: 2 });
    expect(err('properties', '=x')).toMatchObject({ code: 'badKey', line: 1 });
    expect(err('properties', 'a=1\na.b=2')).toMatchObject({ code: 'conflict', line: 2 });
  });
  it('scrittura: array con indici, escape di chiavi e valori, unicode a richiesta', () => {
    const v = { 'a b': 'x=y', s: { l: ['é', 'a\nb'] }, '#c': ' lead' };
    expect(writeConfig('properties', v)).toBe('a\\ b = x=y\ns.l[0] = é\ns.l[1] = a\\nb\n\\#c = \\ lead\n');
    expect(writeConfig('properties', v, opts({ unicodeEscape: true }))).toContain('s.l[0] = \\u00e9');
    expect(writeConfig('properties', { e: '😀' }, opts({ unicodeEscape: true }))).toBe('e = \\ud83d\\ude00\n');
  });
});

describe('.env', () => {
  it('export, commenti, BOM e CRLF, valori vuoti', () => {
    expect(parse('env', '\ufeff# c\r\nexport A=1\r\n  export   B = due \r\nC=\r\n', { types: false })).toEqual({ A: '1', B: 'due', C: '' });
  });
  it('virgolette doppie con escape, singole e backtick letterali', () => {
    const v = parse('env', 'A="a\\nb \\"q\\" \\\\"\nB=\'a\\nb\'\nC=`x y`\nD="42"\nE=42\n');
    expect(v).toEqual({ A: 'a\nb "q" \\', B: 'a\\nb', C: 'x y', D: '42', E: 42 });
  });
  it('commento a fine riga solo dopo uno spazio', () => {
    expect(parse('env', 'A=val # nota\nB=http://x/#frag\nC="a # b" # fuori\nD=#solo\n', { types: false })).toEqual({
      A: 'val', B: 'http://x/#frag', C: 'a # b', D: '#solo',
    });
  });
  it('valore multilinea tra virgolette', () => {
    expect(parse('env', 'K="riga1\nriga2\n# no"\nN=ok\n', { types: false })).toEqual({ K: 'riga1\nriga2\n# no', N: 'ok' });
    expect(err('env', 'K="riga1\nriga2\n# no"\nN')).toMatchObject({ code: 'noSeparator', line: 4 });
  });
  it('valore con = e :, nest con __', () => {
    expect(parse('env', 'URL=postgres://u:p@h/db?a=b\nDB__HOST=h\nDB__PORT=5432\nL__0=a\nL__1=b\n')).toEqual({
      URL: 'postgres://u:p@h/db?a=b', DB: { HOST: 'h', PORT: 5432 }, L: ['a', 'b'],
    });
    expect(Object.keys(parse('env', 'DB__HOST=h\n', { nest: false }) as object)).toEqual(['DB__HOST']);
  });
  it('errori con riga', () => {
    expect(err('env', 'A=1\nsolo')).toMatchObject({ code: 'noSeparator', line: 2 });
    expect(err('env', 'A=1\n1BAD=x')).toMatchObject({ code: 'badKey', line: 2 });
    expect(err('env', 'A=1\nB="aperta\nC=2')).toMatchObject({ code: 'unterminatedQuote', line: 2 });
    expect(err('env', 'A="x" y')).toMatchObject({ code: 'junkAfterQuote', line: 1 });
    expect(err('env', 'A=1\nA__B=2')).toMatchObject({ code: 'conflict', line: 2 });
  });
  it('scrittura: virgolette quando servono, maiuscolo, array con __', () => {
    const text = writeConfig('env', { db: { host: 'h', pw: 'a b#c', n: '42' }, l: [1, 2], q: 'say "hi"\nnow' });
    expect(text).toBe('db__host=h\ndb__pw="a b#c"\ndb__n="42"\nl__0=1\nl__1=2\nq="say \\"hi\\"\\nnow"\n');
    expect(writeConfig('env', { db: { host: 'h' } }, opts({ upperKeys: true }))).toBe('DB__HOST=h\n');
    expect(() => writeConfig('env', { 'a b': 1 })).toThrow(expect.objectContaining({ code: 'badKey', param: 'a b' }));
  });
});

describe('JSON', () => {
  it('errore con riga', () => {
    expect(err('json', '{\n "a": 1,\n "b": }')).toMatchObject({ code: 'json' });
    // la riga c'è solo se il motore JavaScript indica la posizione dell'errore
    const line = err('json', '{\n "a": 1,\n "b": }').line;
    expect(line === undefined || line === 3).toBe(true);
  });
  it('rientro e valori non finiti', () => {
    expect(writeConfig('json', { a: [1] }, opts({ indent: 'tab' }))).toBe('{\n\t"a": [\n\t\t1\n\t]\n}\n');
    expect(writeConfig('json', { a: 1 }, opts({ indent: '4' }))).toBe('{\n    "a": 1\n}\n');
    expect(() => writeConfig('json', { a: NaN })).toThrow(expect.objectContaining({ code: 'nonFinite', param: 'a' }));
  });
  it('radice non oggetto: bene per JSON, errore per gli altri formati', () => {
    const r = convertConfig('[1, 2]', 'json', 'env');
    expect(r).toMatchObject({ ok: false, stage: 'write', code: 'rootObject' });
    expect(convertConfig('[1, 2]', 'json', 'json')).toMatchObject({ ok: true });
  });
});

describe('convertConfig', () => {
  it('TOML → .env con avvisi per null e vuoti non serve: errore TOML null solo verso TOML', () => {
    expect(convertConfig('{"a": null}', 'json', 'toml')).toMatchObject({ ok: false, stage: 'write', code: 'tomlNull', param: 'a' });
    const r = convertConfig('{"a": null, "b": {}}', 'json', 'env');
    expect(r).toMatchObject({ ok: true, text: 'a=\nb=\n' });
    expect(r.ok && r.warnings).toEqual([{ code: 'null', path: 'a' }, { code: 'empty', path: 'b' }]);
  });
  it('errore di lettura riporta fase e riga', () => {
    expect(convertConfig('a=1\n1x=2', 'env', 'json')).toMatchObject({ ok: false, stage: 'parse', code: 'badKey', line: 2 });
  });
  it('esempio reale: TOML → properties', () => {
    const r = convertConfig('[server]\nhost = "h"\nports = [80, 443]\n', 'toml', 'properties');
    expect(r).toMatchObject({ ok: true, text: 'server.host = h\nserver.ports[0] = 80\nserver.ports[1] = 443\n' });
  });
});

describe('round trip', () => {
  const sample = {
    name: 'rrstudio',
    debug: false,
    port: 8080,
    ratio: 0.5,
    empty: '',
    tags: ['a', 'b c'],
    db: { host: 'localhost', url: 'pg://u:p@h/d?x=1', nested: { deep: 'v', n: 7 } },
    servers: [{ host: 'a', port: 1 }, { host: 'b', port: 2 }],
    text: 'riga1\nriga2 "q" \\ # ; =',
    numStr: '42',
  };
  const all: Format[] = ['json', 'toml', 'ini', 'properties', 'env'];
  for (const f of all) {
    it(`oggetto → ${f} → oggetto`, () => {
      // properties non ha virgolette: una stringa numerica tornerebbe numero, quindi si prova con types spento
      const o = opts({ types: f === 'properties' ? false : true });
      const src = f === 'properties' ? JSON.parse(JSON.stringify(sample, (_k, v) => (typeof v === 'number' || typeof v === 'boolean' ? String(v) : v))) : sample;
      const text = writeConfig(f, src, o);
      expect(parseConfig(f, text, o)).toEqual(src);
    });
  }
  it('TOML → JSON → TOML mantiene il contenuto', () => {
    const toml = '# c\ntitle = "T"\nn = 0xff\nd = 1979-05-27\n\n[[a]]\nx = 1\n[a.s]\ny = "z"\n[[a]]\nx = 2\n';
    const json = convertConfig(toml, 'toml', 'json');
    if (!json.ok) throw new Error('json');
    const back = convertConfig(json.text, 'json', 'toml');
    if (!back.ok) throw new Error('toml');
    expect(parseConfig('toml', back.text)).toEqual(parseConfig('toml', toml));
  });
  it('.env → JSON → .env', () => {
    const env = 'A=1\nB="due parole"\nC__D=x\n';
    const j = convertConfig(env, 'env', 'json');
    if (!j.ok) throw new Error('json');
    const back = convertConfig(j.text, 'json', 'env');
    expect(back).toMatchObject({ ok: true, text: 'A=1\nB="due parole"\nC__D=x\n' });
  });
});

describe('offsetOfLine', () => {
  it('indice di inizio riga', () => {
    expect(offsetOfLine('ab\ncd\nef', 1)).toBe(0);
    expect(offsetOfLine('ab\ncd\nef', 3)).toBe(6);
    expect(offsetOfLine('ab', 5)).toBe(2);
  });
});

describe('.env con caratteri speciali', () => {
  it('usa gli apici singoli con $ e `, e si rilegge uguale', () => {
    const src = { PASS: 'pa$$w`rd\\x', MIX: "it's $5" };
    const text = writeConfig('env', src);
    expect(text).toBe("PASS='pa$$w`rd\\x'\nMIX=\"it's $5\"\n");
    expect({ ...(parseConfig('env', text) as object) }).toEqual(src);
  });
});
