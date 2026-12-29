// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { EXCEPTIONS, SOFT_HYPHEN, joinText, stats, syllabify, tokenize, wrapText } from './italian-hyphenation';

// divisioni secondo le regole grammaticali tradizionali
const WORDS = `
ca-sa ta-vo-lo li-bro ro-sa a-mo-re i-so-la u-va e-li-ca
gat-to pal-la mam-ma ros-so pez-zo fer-ro bab-bo cas-sa
ac-qua ac-qui-sto soq-qua-dro nac-que
pa-sta fi-ne-stra co-sto a-sma o-sta-co-lo e-strat-to di-sgra-zia sto-ria spa-zio scia-re sbri-ga-re
la-dro pri-ma qua-dro ti-gre ci-fra a-pri-le li-vre-a a-tle-ta pub-bli-co e-clip-se
ba-gno fi-glio gna-gno-la u-sci-re pe-sce chie-sa la-ghi oc-chi
al-to par-te cam-po den-tro sem-pre con-tro in-stal-la-re per-spi-ca-ce su-bac-que-o
tec-ni-co ip-no-si cap-su-la am-ne-sia at-mo-sfe-ra rit-mo ec-ze-ma
psi-co-lo-go pneu-ma-ti-co gno-mo xe-no-fo-bo
ma-e-stro po-e-ta pa-e-se le-o-ne bo-a-to a-e-re-o
pie-de uo-mo fio-re piu-ma gui-da fiu-me cau-sa feu-do mai poi lui
no-ia ba-ia a-iuo-la a-iu-to gio-iel-lo cuo-io ma-ia-le gua-io ac-qua-io buoi guai miei
piò più giù può cit-tà per-ché co-sì vir-tù
tran-sa-tlan-ti-co sub-lu-na-re pa-u-ra ba-u-le zi-o vi-a po-e-si-a far-ma-ci-a
sport film ul-ti-ma-tum yo-gurt
`.trim().split(/\s+/);

describe('syllabify', () => {
  it('ha almeno 80 parole di riferimento', () => expect(WORDS.length).toBeGreaterThanOrEqual(80));

  it.each(WORDS)('%s', (w) => expect(syllabify(w.replace(/-/g, '')).join('-')).toBe(w));

  it('rispetta maiuscole e apostrofi', () => {
    expect(syllabify("L'amico")).toEqual(["L'a", 'mi', 'co']);
    expect(syllabify("dell'acqua")).toEqual(['del', "l'ac", 'qua']);
    expect(syllabify('dell’acqua')).toEqual(['del', 'l’ac', 'qua']);
    expect(syllabify("po'")).toEqual(["po'"]);
    expect(syllabify('PAURA')).toEqual(['PA', 'U', 'RA']);
  });

  it('le eccezioni ricompongono la parola', () => {
    for (const w of EXCEPTIONS.keys()) expect(syllabify(w).join('')).toBe(w);
  });

  it('parole senza vocali o vuote restano intere', () => {
    expect(syllabify('srl')).toEqual(['srl']);
    expect(syllabify('')).toEqual(['']);
  });
});

describe('testo', () => {
  const tokens = tokenize('La casa, la CASA: 3 gatti!');

  it('conserva punteggiatura e numeri', () => {
    expect(joinText(tokens, '-')).toBe('La ca-sa, la CA-SA: 3 gat-ti!');
    expect(joinText(tokens, '')).toBe('La casa, la CASA: 3 gatti!');
    expect(joinText(tokens, SOFT_HYPHEN)).toContain(`ca${SOFT_HYPHEN}sa`);
  });

  it('conta parole, sillabe e parole diverse', () => {
    const s = stats(tokens);
    expect(s.words).toBe(5);
    expect(s.syllables).toBe(8);
    expect(s.rows.map((r) => r.split)).toEqual(['La', 'ca-sa', 'gat-ti']);
  });

  it('testo vuoto', () => expect(stats(tokenize(''))).toEqual({ words: 0, syllables: 0, rows: [] }));
});

describe('wrapText', () => {
  it('spezza solo fra le sillabe', () => {
    expect(wrapText('la montagna altissima', 8).text).toBe('la mon-\ntagna\naltissi-\nma');
  });
  it('conserva le righe vuote e i trattini esistenti', () => {
    expect(wrapText('uno\n\ndue', 20).text).toBe('uno\n\ndue');
    expect(wrapText('italo-francese', 8).text).toBe('italo-\nfrancese');
  });
  it('non lascia una lettera sola', () => {
    for (const line of wrapText('amore amore amore', 8).text.split('\n')) expect(line).not.toMatch(/(^| )a-$/);
  });
  it('segnala i pezzi più lunghi della riga', () => {
    const r = wrapText('1234567890123', 8);
    expect(r).toEqual({ text: '1234567890123', lines: 1, overflow: 1 });
  });
  it('limita la larghezza ammessa', () => expect(wrapText('uno due tre', 1).text).toBe('uno due\ntre'));
});

describe('parole in -logia e «allergia»', () => {
  it('separa l\'ultima «a»', () => {
    for (const [w, s] of [['psicologia', 'psi-co-lo-gi-a'], ['biologia', 'bio-lo-gi-a'], ['geologia', 'ge-o-lo-gi-a'], ['allergia', 'al-ler-gi-a'], ['ciliegia', 'ci-lie-gia']]) {
      expect(syllabify(w).join('-')).toBe(s);
    }
  });
});
