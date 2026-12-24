// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';
import { validateState } from '../../shared/share-state';
import {
  MAX_ITEMS, addCards, cleanTitle, csvCell, matrixMarkdown, matrixSvg, mdEscape, moveCard, rankRice, riceScore, shiftCard,
  splitTitles, tableMarkdown, tableSvg, toCsv, wrap, type Card, type RiceItem,
} from './priority-matrix';
import { SHARE_SCHEMA, packCards, packRice, unpackCards, unpackRice } from './priority-matrix.share';

const cards = (): Card[] => addCards(addCards([], ['a', 'b', 'c'], 0), ['d'], 1);
const rice = (id: number, reach: string, impact: number, confidence: string, effort: string): RiceItem => ({
  id, title: `n${id}`, reach, impact, confidence, effort,
});
const it_ = (s: string): number | null => parseDecimal(s, 'it');
const names = ['Q0', 'Q1', 'Q2', 'Q3', 'Da sistemare'];

describe('priority-matrix: voci', () => {
  it('pulisce e spezza i titoli', () => {
    expect(cleanTitle('  a \t  b\u0000 ')).toBe('a b');
    expect(splitTitles('uno\r\n\n due \n')).toEqual(['uno', 'due']);
  });
  it('rispetta il tetto di voci e assegna id unici', () => {
    const many = addCards([], Array.from({ length: MAX_ITEMS + 5 }, (_, i) => `v${i}`), 4);
    expect(many).toHaveLength(MAX_ITEMS);
    expect(new Set(many.map((c) => c.id)).size).toBe(MAX_ITEMS);
  });
  it('sposta in coda o prima di un\'altra voce', () => {
    expect(moveCard(cards(), 1, 1).filter((c) => c.q === 1).map((c) => c.title)).toEqual(['d', 'a']);
    expect(moveCard(cards(), 1, 1, 4).filter((c) => c.q === 1).map((c) => c.title)).toEqual(['a', 'd']);
    expect(moveCard(cards(), 1, 0, 1)).toEqual(cards());
    expect(moveCard(cards(), 99, 0)).toEqual(cards());
  });
  it('scambia solo dentro lo stesso riquadro', () => {
    expect(shiftCard(cards(), 2, -1).map((c) => c.title)).toEqual(['b', 'a', 'c', 'd']);
    expect(shiftCard(cards(), 3, 1)).toEqual(cards());
    expect(shiftCard(cards(), 4, -1)).toEqual(cards());
  });
});

describe('priority-matrix: RICE', () => {
  it('portata × impatto × fiducia / sforzo', () => {
    expect(riceScore(500, 2, 80, 2)).toBe(400);
  });
  it('ordina, gestisce i pari merito e lascia in fondo le righe incomplete', () => {
    const r = rankRice([rice(1, '10', 1, '100', '1'), rice(2, '', 1, '100', '1'), rice(3, '1.000', 2, '50', '0,5'), rice(4, '10', 1, '100', '1')], it_);
    expect(r.map((x) => [x.id, x.rank, x.score])).toEqual([[3, 1, 2000], [1, 2, 10], [4, 2, 10], [2, null, null]]);
    expect(r[3].bad).toEqual(['reach']);
  });
  it('segnala sforzo zero e fiducia oltre 100', () => {
    expect(rankRice([rice(1, '10', 1, '101', '0')], it_)[0].bad).toEqual(['confidence', 'effort']);
    expect(rankRice([rice(1, '-1', 1, 'x', '1')], it_)[0].bad).toEqual(['reach', 'confidence']);
  });
});

describe('priority-matrix: esportazioni', () => {
  it('CSV: virgolette, separatore e formule disinnescate', () => {
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('di "x"')).toBe('"di ""x"""');
    expect(csvCell('=1+1')).toBe("'=1+1");
    // un numero negativo non è una formula (virgolette solo per la virgola)
    expect(csvCell('-5,5')).toBe('"-5,5"');
    expect(csvCell('-5')).toBe('-5');
    expect(toCsv([['a', 'b']], ';')).toBe('a;b\r\n');
  });
  it('Markdown: la punteggiatura non diventa formattazione', () => {
    expect(mdEscape('*a* <b> | #')).toBe('\\*a\\* \\<b\\> \\| \\#');
    expect(mdEscape('1. primo')).toBe('1\\. primo');
    const md = matrixMarkdown('T', cards(), names);
    expect(md).toContain('## Q0\n\n- a\n- b\n- c\n\n## Q1\n\n- d');
    expect(md).not.toContain('Da sistemare');
    expect(tableMarkdown('T', [['a', 'b'], ['1', 'x|y']])).toContain('| --- | --- |\n| 1 | x\\|y |');
  });
  it('SVG senza markup dell\'utente', () => {
    const d = matrixSvg('T', addCards([], ['<script>&'], 4), names);
    expect(d.svg).not.toContain('<script>');
    expect(d.svg).toContain('&lt;script&gt;&amp;');
    expect(d.svg).toContain('Da sistemare');
    expect(tableSvg('T', [['#', 'N', 'a', 'b', 'c', 'd', 'e'], ['1', '<x>', '', '', '', '', '']]).svg).toContain('&lt;x&gt;');
  });
  it('manda a capo anche le parole lunghissime', () => {
    expect(wrap('aaaa bb cc', 5)).toEqual(['aaaa', 'bb cc']);
    expect(wrap('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
  });
});

describe('priority-matrix: link', () => {
  it('va e torna, anche con la barra nel testo', () => {
    const c = addCards([], ['a|b'], 2);
    expect(unpackCards(packCards(c))).toEqual(c);
    const r = [rice(1, '10', 0.5, '80', '2')];
    r[0].title = 'x|y';
    expect(unpackRice(packRice(r))).toEqual(r);
  });
  it('scarta righe non valide', () => {
    expect(unpackCards(['9|a', '1|  ', 'niente'])).toEqual([]);
    expect(unpackRice(['1|7|1|1|t', '1|1|1'])).toEqual([]);
    expect(validateState(SHARE_SCHEMA, { mode: 'altro', __proto__: {} })).toBeNull();
  });
});
