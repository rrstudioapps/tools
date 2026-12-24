// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { compilePlural, parsePluralForms, pluralExamples } from './plural';
import {
  SAMPLE_PO, checkEntry, computeStats, escapePo, formatString, matchesSearch, parsePo, parsePoBytes, placeholders, serializePo, statusOf, toCsv,
} from './po-file-viewer';

const HEAD = 'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n"Plural-Forms: nplurals=2; plural=(n != 1);\\n"\n\n';
const one = (body: string) => parsePo(HEAD + body);
const issues = (body: string) => {
  const f = one(body);
  return checkEntry(f.entries[0], f).map((i) => [i.kind, i.form, i.detail]);
};

describe('plural', () => {
  // espressioni del manuale di gettext («Plural forms»)
  const polish = 'nplurals=3; plural=n==1 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2;';
  const arabic = 'nplurals=6; plural=n==0 ? 0 : n==1 ? 1 : n==2 ? 2 : n%100>=3 && n%100<=10 ? 3 : n%100>=11 ? 4 : 5;';

  it('sceglie le forme del polacco e dell’arabo', () => {
    const p = parsePluralForms(polish)!;
    expect([1, 2, 5, 12, 22, 25, 112].map(p.select)).toEqual([0, 1, 2, 2, 1, 2, 2]);
    const a = parsePluralForms(arabic)!;
    expect([0, 1, 2, 3, 11, 100].map(a.select)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(pluralExamples(a).values[1]).toEqual([1]);
    expect(pluralExamples(a).outOfRange).toBeNull();
  });

  it('rispetta precedenza, corto circuito e divisione intera', () => {
    expect(compilePlural('1+2*3 == 7')!(0)).toBe(1);
    expect(compilePlural('!n + 7/2')!(0)).toBe(4);
    expect(compilePlural('n && 10%n')!(0)).toBe(0);
  });

  it('rifiuta codice e sintassi sbagliata', () => {
    for (const bad of ['alert(1)', 'n ==', '(n', 'n ? 1', 'n n', 'constructor', '('.repeat(500) + 'n' + ')'.repeat(500)]) {
      expect(compilePlural(bad)).toBeNull();
    }
    expect(parsePluralForms('nplurals=0; plural=0;')).toBeNull();
    expect(pluralExamples(parsePluralForms('nplurals=2; plural=n;')!).outOfRange).toBe(2);
  });
});

describe('parsePo', () => {
  it('legge contesto, plurali, commenti, fuzzy e obsoleti', () => {
    const f = parsePo(SAMPLE_PO);
    expect(f.problems).toEqual([]);
    expect(f.header.get('language')).toBe('it');
    expect(f.entries).toHaveLength(7);
    expect(f.entries[0].extractedComments).toEqual(['Titolo della finestra']);
    expect(f.entries[0].references).toEqual(['src/app.c:12']);
    expect(f.entries[1].msgstr).toEqual(['%d file eliminato', '%d file eliminati']);
    expect(f.entries[2].context).toBe('menu');
    expect(f.entries[3].previous).toEqual(['msgid "Save file"']);
    expect(f.entries.map(statusOf)).toEqual(['translated', 'translated', 'translated', 'fuzzy', 'translated', 'untranslated', 'obsolete']);
    expect(computeStats(f.entries)).toEqual({ total: 6, translated: 4, fuzzy: 1, untranslated: 1, obsolete: 1, percent: 66 });
  });

  it('unisce le righe e interpreta gli escape, anche ottali ed esadecimali in UTF-8', () => {
    const f = one('msgid ""\n"a\\tb\\n"\n"\\"c\\" \\\\ \\303\\250 \\xc3\\xa8"\nmsgstr "x" "y"\n');
    expect(f.entries[0].msgid).toBe('a\tb\n"c" \\ è è');
    expect(f.entries[0].msgstr).toEqual(['xy']);
  });

  it('separa voci senza riga vuota e accetta il contesto vuoto', () => {
    const f = one('msgid "a"\nmsgstr "1"\nmsgctxt ""\nmsgid "a"\nmsgstr "2"\n# c\nmsgid "b"\nmsgstr "3"\n');
    expect(f.entries.map((e) => [e.context, e.msgid])).toEqual([[null, 'a'], ['', 'a'], [null, 'b']]);
    expect(f.problems).toEqual([]);
  });

  it('segnala gli errori con il numero di riga', () => {
    const f = parsePo('msgid "a"\nmsgstr "b\n\nmsgid "a"\nmsgstr "\\q"\n\nfoo "x"\n\nmsgid "z"\n');
    expect(f.problems.map((p) => [p.line, p.code])).toEqual([
      [2, 'string'], [5, 'escape'], [4, 'duplicate'], [7, 'keyword'], [9, 'missingMsgstr'],
    ]);
  });

  it('gestisce BOM, CRLF, .pot e codifica ISO-8859-1', () => {
    const f = parsePo('\ufeffmsgid "a"\r\nmsgstr ""\r\n');
    expect(f.problems[0].code).toBe('bom');
    expect(f.eol).toBe('\r\n');
    expect(parsePo('msgid ""\nmsgstr "Plural-Forms: nplurals=INTEGER; plural=EXPRESSION;\\n"\n').problems).toEqual([]);
    const src = 'msgid ""\nmsgstr "Content-Type: text/plain; charset=ISO-8859-1\\n"\n\nmsgid "is"\nmsgstr "\xe8"\n';
    const latin = parsePoBytes(Uint8Array.from(src, (c) => c.charCodeAt(0)));
    expect(latin.entries[0].msgstr[0]).toBe('è');
    expect(serializePo(latin, new Map())).toContain('charset=UTF-8');
  });

  it('avvisa dei byte non validi nella codifica dichiarata', () => {
    const bytes = Uint8Array.from('msgid "a"\nmsgstr "\xe8"\n', (c) => c.charCodeAt(0));
    expect(parsePoBytes(bytes).problems.map((p) => p.code)).toEqual(['bytes']);
  });

  it('avvisa se Plural-Forms manca o non si legge', () => {
    expect(parsePo('msgid "a"\nmsgid_plural "b"\nmsgstr[0] ""\nmsgstr[1] ""\n').problems.map((p) => p.code)).toEqual(['pluralMissing']);
    expect(parsePo('msgid ""\nmsgstr "Plural-Forms: nplurals=2; plural=x;\\n"\n').problems.map((p) => p.code)).toEqual(['pluralHeader']);
  });
});

describe('controlli', () => {
  it('riconosce i segnaposto e ignora le percentuali', () => {
    expect([...placeholders('50% off, 100%% sure').positional]).toEqual([]);
    expect([...placeholders('%2$s e %1$-5.2f').positional]).toEqual([[2, 's'], [1, 'f']]);
    expect([...placeholders('%(n)d {a} {{ b }} ${c} {0:>3}').named]).toEqual(['%(n)d', '{a}', '{{ b }}', '${c}', '{0:>3}']);
  });

  it('trova segnaposto mancanti, in più o in ordine sbagliato', () => {
    expect(issues('msgid "Hi {name} %s"\nmsgstr "Ciao {nome} %s"\n')).toEqual([['missing', -1, '{name}'], ['extra', -1, '{nome}']]);
    expect(issues('msgid "%d of %s"\nmsgstr "%s di %d"\n')).toEqual([['order', -1, '%d %s']]);
    expect(issues('msgid "%d of %s"\nmsgstr "%2$s: %1$d"\n')).toEqual([]);
    expect(issues('msgid "%s"\nmsgstr "%d"\n')).toEqual([['missing', -1, '%s'], ['extra', -1, '%d']]);
    expect(issues('#, no-c-format\nmsgid "%s"\nmsgstr "x"\n')).toEqual([]);
  });

  it('confronta gli a capo iniziali e finali', () => {
    expect(issues('msgid "a\\n"\nmsgstr "\\nb"\n')).toEqual([['startNewline', -1, ''], ['endNewline', -1, '']]);
  });

  it('nei plurali il numero si può omettere solo nella forma per un valore', () => {
    expect(issues('msgid "one file"\nmsgid_plural "%d files"\nmsgstr[0] "un file"\nmsgstr[1] "%d file"\n')).toEqual([]);
    expect(issues('msgid "%d file"\nmsgid_plural "%d files"\nmsgstr[0] "un file"\nmsgstr[1] "tanti"\n')).toEqual([['missing', 1, '%d']]);
    expect(issues('msgid "a"\nmsgid_plural "b"\nmsgstr[0] "x"\n')).toEqual([['forms', -1, '1/2']]);
  });
});

describe('scrittura', () => {
  it('senza modifiche il file resta identico', () => {
    for (const src of [SAMPLE_PO, SAMPLE_PO.replace(/\n/g, '\r\n'), 'msgid "a"\nmsgstr "\\303\\250"']) {
      expect(serializePo(parsePo(src), new Map())).toBe(src);
    }
  });

  it('riscrive solo le voci cambiate e rilegge gli stessi valori', () => {
    const f = parsePo(SAMPLE_PO);
    const long = 'riga uno "citata"\n' + 'parola '.repeat(30) + '\\ fine\t\x01';
    const out = serializePo(f, new Map([
      [3, { msgstr: ['Salva tutti i file'], fuzzy: false }],
      [5, { msgstr: [long], fuzzy: true }],
    ]));
    const g = parsePo(out);
    expect(g.problems).toEqual([]);
    expect(g.entries[3]).toMatchObject({ msgstr: ['Salva tutti i file'], flags: [], previous: [] });
    expect(g.entries[5]).toMatchObject({ msgstr: [long], flags: ['fuzzy'] });
    expect(g.entries[1].msgstr).toEqual(f.entries[1].msgstr);
    expect(out).toContain('#, fuzzy\nmsgid "Settings"');
    expect(out).toContain('#~ msgstr "Vecchia etichetta"');
  });

  it('mantiene le altre flag e va a capo come gettext', () => {
    const f = one('#, fuzzy, c-format\nmsgid "a"\nmsgstr "b"\n');
    expect(serializePo(f, new Map([[0, { msgstr: ['b'], fuzzy: false }]]))).toContain('#, c-format\nmsgid "a"');
    expect(formatString('msgstr', 'a\nb\n')).toEqual(['msgstr ""', '"a\\n"', '"b\\n"']);
    expect(formatString('msgstr', 'a\n')).toEqual(['msgstr "a\\n"']);
    expect(escapePo('\x00"')).toBe('\\000\\"');
  });

  it('esporta il CSV proteggendo le formule', () => {
    const f = one('msgid "=1+1"\nmsgstr "a, \\"b\\""\n');
    expect(toCsv(f.entries, true).split('\r\n')[1]).toBe(`,'=1+1,,,"a, ""b""",translated,,`);
    expect(toCsv(f.entries, false).split('\r\n')[1]).toBe(`,=1+1,,,"a, ""b""",translated,,`);
  });

  it('cerca in originale, traduzione e riferimenti', () => {
    const e = parsePo(SAMPLE_PO).entries[0];
    expect(matchesSearch(e, 'benven')).toBe(true);
    expect(matchesSearch(e, 'app.c')).toBe(true);
    expect(matchesSearch(e, 'zzz')).toBe(false);
  });
});
