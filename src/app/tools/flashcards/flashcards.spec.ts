// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_CARDS, MAX_SIDE, answer, boxCounts, cardKey, checkAnswer, detectSeparator, fromDeckFile, isDue, parseDeck, parseRows,
  printSheets, shuffle, startSession, toDeckFile, toTsv,
} from './flashcards';

const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ front: `d${i + 1}`, back: `r${i + 1}` }));

describe('lettura del mazzo', () => {
  it('riconosce tabulazione, punto e virgola e virgola', () => {
    expect(detectSeparator('a\tb;c')).toBe('\t');
    expect(detectSeparator('a;b\nc;d')).toBe(';');
    expect(detectSeparator('a,b')).toBe(',');
    expect(parseDeck('cane;dog\ngatto;cat', 'auto', false).cards).toEqual([
      { front: 'cane', back: 'dog' },
      { front: 'gatto', back: 'cat' },
    ]);
  });

  it('gestisce virgolette, a capo nei campi e campi in più', () => {
    expect(parseRows('"a,1","di ""così""\nsu due righe"\n', ',')).toEqual([['a,1', 'di "così"\nsu due righe']]);
    expect(parseDeck('cane,dog,hound', 'comma', false).cards[0].back).toBe('dog, hound');
  });

  it('una virgoletta senza chiusura resta testo e non mangia le righe seguenti', () => {
    const d = parseDeck('"ciao;hello\nsì;yes\n"A" lettera;letter', 'semicolon', false);
    expect(d.cards.map((c) => c.front)).toEqual(['"ciao', 'sì', '"A" lettera']);
  });

  it('salta intestazione, righe incomplete e BOM', () => {
    const d = parseDeck('\uFEFFfronte\tretro\r\nuno\tone\r\nsolo\r\n\r\n\tvuoto', 'auto', true);
    expect(d.cards).toEqual([{ front: 'uno', back: 'one' }]);
    expect(d.skipped).toBe(2);
  });

  it('rispetta i limiti', () => {
    const d = parseDeck(Array.from({ length: MAX_CARDS + 3 }, (_, i) => `${i};x`).join('\n'), 'semicolon', false);
    expect([d.cards.length, d.dropped]).toEqual([MAX_CARDS, 3]);
    const long = parseDeck(`a;${'y'.repeat(MAX_SIDE + 1)}`, 'semicolon', false);
    expect([long.cards[0].back.length, long.truncated]).toEqual([MAX_SIDE, 1]);
    expect(parseDeck('', 'auto', false).cards).toEqual([]);
  });

  it('il testo con tabulazioni torna identico', () => {
    const list = [{ front: '"tra virgolette"', back: 'due\nrighe\te tab' }];
    expect(parseDeck(toTsv(list), 'tab', false).cards).toEqual(list);
    expect(cardKey(list[0])).not.toBe(cardKey({ front: 'x', back: 'y' }));
  });
});

describe('scatole di Leitner', () => {
  it('la scatola n è di turno ogni 2^(n-1) giri', () => {
    expect([1, 2, 3, 4, 5].map((b) => isDue(b, 4))).toEqual([true, true, true, false, false]);
    expect([1, 2, 3].map((b) => isDue(b, 1))).toEqual([true, false, false]);
  });

  it('giusta sale, sbagliata torna alla prima, il giro avanza', () => {
    let s = startSession([1, 1], 1, null);
    expect(s.queue).toEqual([0, 1]);
    s = answer(s, true, null);
    expect([s.boxes, s.pos, s.round]).toEqual([[2, 1], 1, 1]);
    s = answer(s, false, null);
    expect([s.round, s.queue]).toEqual([2, [1, 0]]);
    s = answer(answer(s, true, null), true, null);
    expect(s.boxes).toEqual([3, 2]);
    // giro 3: nessuna delle due è di turno, si passa al 4
    expect([s.round, s.queue]).toEqual([4, [1, 0]]);
  });

  it('non supera l\'ultima scatola e regge il mazzo vuoto', () => {
    const s = answer(startSession([5], 16, null), true, null);
    expect([s.boxes, s.round]).toEqual([[5], 32]);
    const empty = startSession([], 1, null);
    expect(empty.queue).toEqual([]);
    expect(answer(empty, true, null)).toBe(empty);
    expect(boxCounts([1, 1, 5, 9, 0])).toEqual([3, 0, 0, 0, 2]);
  });

  it('mescola senza perdere carte', () => {
    let k = 0;
    const out = shuffle([1, 2, 3, 4, 5], () => [0.1, 0.7, 0.3, 0.9][k++ % 4]);
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('risposta scritta', () => {
  it('ignora maiuscole, spazi e punteggiatura finale', () => {
    expect(checkAnswer('New York.', '  new   york ')).toBe('exact');
    expect(checkAnswer("l'acqua", 'L’acqua')).toBe('exact');
  });

  it('distingue gli accenti e accetta le alternative', () => {
    expect(checkAnswer('perché', 'perche')).toBe('accents');
    expect(checkAnswer('perche\u0301', 'perch\u00e9')).toBe('exact');
    expect(checkAnswer('dog / hound', 'hound')).toBe('exact');
    expect(checkAnswer('km/h', 'km')).toBe('wrong');
    expect(checkAnswer('cane', '')).toBe('wrong');
    expect(checkAnswer('?', '?')).toBe('exact');
  });
});

describe('stampa fronte-retro', () => {
  it('specchia il retro sul lato lungo', () => {
    const [front, back] = printSheets(cards(3), 'long');
    expect(front.cells.slice(0, 4)).toEqual(['d1', 'd2', 'd3', null]);
    expect(back.cells.slice(0, 4)).toEqual(['r2', 'r1', null, 'r3']);
  });

  it('specchia il retro sul lato corto e va a pagina nuova ogni 8 carte', () => {
    const sheets = printSheets(cards(9), 'short');
    expect(sheets.map((s) => s.side)).toEqual(['front', 'back', 'front', 'back']);
    expect(sheets[1].cells.slice(6)).toEqual(['r1', 'r2']);
    expect(sheets[3].cells[6]).toBe('r9');
    expect(printSheets([], 'long')).toEqual([]);
  });
});

describe('file del mazzo', () => {
  it('salva e rilegge carte, scatole e giro', () => {
    const data = { cards: cards(2), boxes: [3, 1], round: 7 };
    expect(fromDeckFile(toDeckFile(data))).toEqual(data);
  });

  it('rifiuta file estranei o rotti', () => {
    for (const bad of ['', '{', 'null', '[]', '{"cards":[]}', '{"app":"rrstudio-flashcards","version":2,"cards":[]}', '{"app":"rrstudio-flashcards","version":1,"cards":[{"front":1}]}']) {
      expect(fromDeckFile(bad)).toBeNull();
    }
  });
});
