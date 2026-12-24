// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { MAX_PEOPLE, OrgError, layout, orgSvg, parseIndented, parseRows, pngSize, wrap, type Layout } from './org-chart';

const managers = (o: { people: { manager: number }[] }) => o.people.map((p) => p.manager);

/** Nessun riquadro tocca un altro e tutti stanno dentro il disegno. */
function noOverlap(l: Layout): void {
  l.boxes.forEach((a, i) => {
    expect(a.x).toBeGreaterThanOrEqual(0);
    expect(a.x + l.boxW).toBeLessThanOrEqual(l.width);
    expect(a.y + l.boxH).toBeLessThanOrEqual(l.height);
    for (const b of l.boxes.slice(i + 1)) expect(Math.abs(a.x - b.x) >= l.boxW || Math.abs(a.y - b.y) >= l.boxH).toBe(true);
  });
}

describe('testo rientrato', () => {
  it('legge nomi, ruoli e gerarchia', () => {
    const o = parseIndented('Ada | Direttrice\n  Bruno - Vendite\n\tCarla\n  - Dario\nElena');
    expect(o.people[0]).toEqual({ name: 'Ada', role: 'Direttrice', manager: -1 });
    expect(o.people[1].role).toBe('Vendite');
    expect(managers(o)).toEqual([-1, 0, 1, 0, -1]);
  });
  it('non spezza i nomi con il trattino', () => {
    expect(parseIndented('Anna-Maria Rossi').people[0].name).toBe('Anna-Maria Rossi');
  });
  it('rifiuta un testo vuoto o troppo lungo', () => {
    expect(() => parseIndented(' \n')).toThrow(OrgError);
    expect(() => parseIndented('a\n'.repeat(MAX_PEOPLE + 1))).toThrow('many');
  });
});

describe('tabella', () => {
  it('riconosce l\'intestazione in qualsiasi ordine', () => {
    const o = parseRows([['Responsabile', 'Nome', 'Ruolo'], ['', 'Ada', 'CEO'], ['ada', 'Bruno', 'CTO']]);
    expect(o.people.map((p) => p.name)).toEqual(['Ada', 'Bruno']);
    expect(managers(o)).toEqual([-1, 0]);
    expect(o.warnings).toEqual([]);
  });
  it('senza intestazione usa nome, ruolo, responsabile', () => {
    expect(managers(parseRows([['Ada'], ['Bruno', '', 'Ada']]))).toEqual([-1, 0]);
  });
  it('segnala i responsabili inesistenti', () => {
    const o = parseRows([['Ada', '', 'Zeno']]);
    expect(o.warnings).toEqual([{ code: 'unknown', name: 'Ada', manager: 'Zeno' }]);
    expect(managers(o)).toEqual([-1]);
  });
  it('segnala e apre i cicli, anche su sé stessi', () => {
    const o = parseRows([['a', '', 'b'], ['b', '', 'c'], ['c', '', 'a'], ['d', '', 'd'], ['e', '', 'a']]);
    expect(o.warnings).toEqual([{ code: 'cycle', names: ['a', 'b', 'c'] }, { code: 'cycle', names: ['d'] }]);
    expect(managers(o)).toEqual([-1, 2, 0, -1, 0]);
  });
  it('rifiuta un responsabile con nome ripetuto, non un omonimo senza collaboratori', () => {
    expect(() => parseRows([['a'], ['a'], ['b', '', 'a']])).toThrow('ambiguous');
    expect(parseRows([['a'], ['a']]).people).toHaveLength(2);
  });
});

describe('disposizione e SVG', () => {
  const o = parseIndented('A\n B\n  C\n  D\n  E\n F\n G\n  H\nI\n L');

  it('non sovrappone i riquadri nei due versi', () => {
    noOverlap(layout(o.people, 'vertical'));
    noOverlap(layout(o.people, 'horizontal'));
  });
  it('centra il responsabile e colora per ramo', () => {
    const l = layout(o.people, 'vertical');
    expect(l.boxes[1].x).toBe((l.boxes[2].x + l.boxes[4].x) / 2);
    expect(l.boxes.map((b) => b.branch)).toEqual([-1, 0, 0, 0, 0, 1, 2, 2, -1, 3]);
    expect(l.links).toHaveLength(8);
    const h = layout(o.people, 'horizontal');
    expect(h.boxes[1].x).toBeGreaterThan(h.boxes[0].x);
  });
  it('produce XML valido anche con caratteri speciali', () => {
    const svg = orgSvg(layout(parseIndented('<b> & "x" | <script>').people, 'vertical'), true);
    expect(new DOMParser().parseFromString(svg, 'image/svg+xml').getElementsByTagName('parsererror')).toHaveLength(0);
    expect(svg).not.toContain('<script');
  });
  it('va a capo e tronca', () => {
    expect(wrap('uno due tre', 7, 2)).toEqual(['uno due', 'tre']);
    expect(wrap('abcdefghij', 4, 2)).toEqual(['abcd', 'efg…']);
    expect(wrap('')).toEqual([]);
  });
  it('tiene il PNG entro i limiti del canvas', () => {
    expect(pngSize(400, 200)).toEqual({ width: 800, height: 400 });
    const big = pngSize(60000, 300);
    expect(big.width).toBeLessThanOrEqual(8000);
    expect(big.height).toBeGreaterThan(0);
  });
});
