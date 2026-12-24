// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  LIMITS, addCard, addColumn, cardCount, editCard, editColumn, emptyBoard, isDate, isOverdue, matches, moveCard, moveColumn, overLimit,
  parseBoard, parseLabels, removeCard, removeColumn, toCsv, toJson, toMarkdown, type Board,
} from './kanban-board';

const board = (): Board => addCard(addCard(addCard(emptyBoard(), 1, 'a'), 1, 'b'), 2, 'c');
const titles = (b: Board) => b.columns.map((c) => c.cards.map((k) => k.title).join(''));

describe('kanban-board: operazioni', () => {
  it('aggiunge schede con identificativi distinti e ignora i titoli vuoti', () => {
    const b = board();
    expect(titles(b)).toEqual(['ab', 'c', '']);
    const ids = b.columns.flatMap((c) => [c.id, ...c.cards.map((k) => k.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(addCard(b, 1, '  ')).toBe(b);
  });

  it('sposta le schede: in fondo, davanti a un\'altra, casi senza effetto', () => {
    const b = board();
    const [a, second] = b.columns[0].cards;
    const c = b.columns[1].cards[0];
    expect(titles(moveCard(b, a.id, 2))).toEqual(['b', 'ca', '']);
    expect(titles(moveCard(b, c.id, 1, second.id))).toEqual(['acb', '', '']);
    expect(titles(moveCard(b, second.id, 1, a.id))).toEqual(['ba', 'c', '']);
    expect(moveCard(b, a.id, 99)).toBe(b);
    expect(moveCard(b, 99, 2)).toBe(b);
    expect(moveCard(b, a.id, 1, a.id)).toBe(b);
  });

  it('colonne: aggiunta, ordine, rimozione, limite di quantità', () => {
    let b = addColumn(board(), 'x');
    expect(b.columns).toHaveLength(4);
    expect(moveColumn(b, 1, -1)).toBe(b);
    expect(moveColumn(b, 1, 1).columns.map((c) => c.id).slice(0, 2)).toEqual([2, 1]);
    expect(removeColumn(b, 1).columns).toHaveLength(3);
    for (let i = 0; i < 20; i++) b = addColumn(b, 'y');
    expect(b.columns).toHaveLength(LIMITS.columns);
  });

  it('limite WIP, modifica e rimozione di una scheda', () => {
    const b = editColumn(board(), 1, { limit: 1 });
    expect(overLimit(b.columns[0])).toBe(true);
    expect(overLimit(b.columns[1])).toBe(false);
    const id = b.columns[0].cards[0].id;
    expect(editCard(b, id, { title: 'z' }).columns[0].cards[0].title).toBe('z');
    expect(cardCount(removeCard(b, id))).toBe(2);
  });

  it('etichette, date, scadenze e ricerca', () => {
    expect(parseLabels(' uno, due,UNO, ,tre')).toEqual(['uno', 'due', 'tre']);
    expect(parseLabels(Array.from({ length: 20 }, (_, i) => i).join(','))).toHaveLength(LIMITS.labels);
    expect([isDate('2028-02-29'), isDate('2027-02-29'), isDate('2027-2-1'), isDate('')]).toEqual([true, false, false, false]);
    expect([isOverdue('2026-12-23', '2026-12-24'), isOverdue('2026-12-24', '2026-12-24'), isOverdue('', '2026-12-24'), isOverdue('2026-01-01', '')]).toEqual([true, false, false, false]);
    const card = { id: 1, title: 'Comprare LATTE', notes: 'fresco', labels: ['casa'], due: '' };
    expect([matches(card, 'latte'), matches(card, 'Casa'), matches(card, ' '), matches(card, 'pane')]).toEqual([true, true, true, false]);
  });
});

describe('kanban-board: file', () => {
  it('salvataggio e ripresa', () => {
    const b = editCard({ ...board(), title: 'T' }, board().columns[0].cards[0].id, { notes: 'n\nm', labels: ['l'], due: '2026-12-31' });
    const back = parseBoard(toJson(b))!;
    expect(back.title).toBe('T');
    expect(titles(back)).toEqual(titles(b));
    expect(back.columns[0].cards[0]).toMatchObject({ notes: 'n\nm', labels: ['l'], due: '2026-12-31' });
    expect(toJson(parseBoard(toJson(back))!)).toBe(toJson(back));
  });

  it('rifiuta i file non validi', () => {
    const good = JSON.parse(toJson(board()));
    const broken = (change: (d: typeof good) => void) => {
      const copy = structuredClone(good);
      change(copy);
      return parseBoard(JSON.stringify(copy));
    };
    expect(parseBoard('no')).toBeNull();
    expect(parseBoard('[]')).toBeNull();
    expect(broken((d) => (d.format = 'x'))).toBeNull();
    expect(broken((d) => (d.version = 2))).toBeNull();
    expect(broken((d) => (d.columns[0].limit = -1))).toBeNull();
    expect(broken((d) => (d.columns[0].cards[0].title = ''))).toBeNull();
    expect(broken((d) => (d.columns[0].cards[0].due = '2026-13-01'))).toBeNull();
    expect(broken((d) => (d.columns[0].cards[0].labels = [1]))).toBeNull();
    expect(broken((d) => (d.columns[0].cards = null))).toBeNull();
    expect(parseBoard(' '.repeat(LIMITS.file + 1))).toBeNull();
  });

  it('CSV protetto dalle formule e Markdown', () => {
    const b = addCard(emptyBoard(), 1, '=1+1, "x"');
    expect(toCsv(b, ['A', 'B', 'C'], ['colonna', 'titolo', 'note', 'etichette', 'scadenza'])).toBe(
      'colonna,titolo,note,etichette,scadenza\r\nA,"\'=1+1, ""x""",,,\r\n',
    );
    const md = toMarkdown(editCard(b, b.columns[0].cards[0].id, { title: 't', due: '2026-12-31', labels: ['l'], notes: 'uno\ndue' }), ['A', 'B', 'C'], 'Bacheca');
    expect(md).toContain('# Bacheca\n\n## A\n\n- t — 2026-12-31 `l`\n  uno\n  due\n\n## B');
  });
});
