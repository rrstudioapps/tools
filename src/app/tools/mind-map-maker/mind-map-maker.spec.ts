// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { MMP_DICTIONARIES } from './mind-map-maker.i18n';
import { BRANCH_COLORS, LIMITS, MindError, countNodes, layout, mapSvg, opmlToOutline, parseOutline, toMarkdown, toOpml, type Node } from './mind-map-maker';

const code = (run: () => unknown) => {
  try {
    run();
  } catch (e) {
    if (e instanceof MindError) return e.code;
    throw e;
  }
  return null;
};
const shape = (n: Node): unknown => (n.children.length ? [n.label, n.children.map(shape)] : n.label);

describe('mind-map-maker: lettura', () => {
  it('elenco rientrato con spazi, tabulazioni e trattini', () => {
    expect(shape(parseOutline('Viaggio\n\tMete\n\t\t- Roma\n\t\t* Napoli\n  1. Costi', 'x')!)).toEqual(['Viaggio', [['Mete', ['Roma', 'Napoli']], 'Costi']]);
  });

  it('Markdown: titoli ed elenchi, segni in linea tolti, snake_case intatto', () => {
    const md = '# **Piano**\n\n## Uno\n- [link](http://x) `a`\n  - *b* nome_di_file\n## Due ##\ntesto\n---\n```';
    expect(shape(parseOutline(md, 'x')!)).toEqual(['Piano', [['Uno', [['link a', ['b nome_di_file']]]], ['Due', ['testo']]]]);
  });

  it('più voci al primo livello vanno sotto il titolo, con id stabili', () => {
    const root = parseOutline('a\nb\n  c', 'Mappa')!;
    expect(root.label).toBe('Mappa');
    expect(root.children[1].children[0].id).toBe('1.0');
    expect(countNodes(root)).toBe(4);
    expect(parseOutline('  \n\n', 'x')).toBeNull();
  });

  it('limiti', () => {
    expect(code(() => parseOutline('a\n'.repeat(LIMITS.nodes + 1), 'x'))).toBe('many');
    expect(code(() => parseOutline(Array.from({ length: LIMITS.depth + 1 }, (_, i) => ' '.repeat(i) + 'a').join('\n'), 'x'))).toBe('deep');
    expect(code(() => parseOutline('a'.repeat(LIMITS.text + 1), 'x'))).toBe('size');
    expect(parseOutline('a'.repeat(500), 'x')!.label).toHaveLength(LIMITS.label);
  });
});

describe('mind-map-maker: Markdown e OPML', () => {
  const root = parseOutline('Radice <&>\n  "Uno"\n    due\n  tre', 'x')!;

  it('andata e ritorno', () => {
    expect(shape(parseOutline(toMarkdown(root), 'x')!)).toEqual(shape(root));
    expect(shape(parseOutline(opmlToOutline(toOpml(root)), 'x')!)).toEqual(shape(root));
  });

  it('OPML non valido', () => {
    expect(code(() => opmlToOutline('<opml><body>'))).toBe('opml');
    expect(code(() => opmlToOutline('<html/>'))).toBe('opml');
    expect(code(() => opmlToOutline('<opml version="2.0"><body/></opml>'))).toBe('opml');
    expect(opmlToOutline('<opml><body><outline title="t"><outline><outline text="a&#10;b"/></outline></outline></body></opml>')).toBe('- t\n  - a b');
  });
});

describe('mind-map-maker: disegno', () => {
  const text = 'Centro\n' + Array.from({ length: 5 }, (_, i) => `  Ramo ${i} ${'parola lunga '.repeat(i)}\n` + '    foglia con un testo piuttosto lungo che va a capo\n'.repeat(i)).join('') + '  ' + 'x'.repeat(90);
  const root = parseOutline(text, 'x')!;

  it.each(['right', 'both'] as const)('nessun nodo si sovrappone e tutto sta dentro (%s)', (sides) => {
    const m = layout(root, sides, new Set(), true);
    expect(m.nodes).toHaveLength(countNodes(root));
    for (const [i, a] of m.nodes.entries()) {
      expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= m.width && a.y + a.height <= m.height).toBe(true);
      for (const b of m.nodes.slice(i + 1))
        expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    }
    expect(m.nodes.some((n) => n.side === -1)).toBe(sides === 'both');
    expect(mapSvg(m)).not.toContain('NaN');
  });

  it('ramo richiuso: figli nascosti e contati', () => {
    const open = layout(root, 'right', new Set(), false);
    const closed = layout(root, 'right', new Set(['4']), false);
    expect(open.nodes.length - closed.nodes.length).toBe(4);
    expect(closed.nodes.find((n) => n.id === '4')!.hidden).toBe(4);
    expect(mapSvg(closed)).toContain('+4');
  });

  it('colori con contrasto di almeno 4,5:1 sul bianco', () => {
    for (const color of BRANCH_COLORS) {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('testi con escape', () => {
    const svg = mapSvg(layout(parseOutline('<script>\n  a', 'x')!, 'right', new Set(), true));
    expect(svg).not.toContain('<script>');
  });
});

it('mind-map-maker: gli esempi delle due lingue si leggono', () => {
  for (const lang of ['it', 'en'] as const) expect(countNodes(parseOutline(MMP_DICTIONARIES[lang]['mmp.example'], 'x')!)).toBe(16);
});
