// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_CELLS, MAX_INPUT, MAX_SVG_CELLS, brailleSvg, cells, drawBraille, fromBraille, toBraille, wrapCells } from './braille-translator';

const it_ = (s: string) => toBraille(s, 'it').text;
const en = (s: string) => toBraille(s, 'en').text;

describe('celle e alfabeto', () => {
  it('numera i punti come nello standard Unicode', () => {
    expect(cells('1')).toBe('⠁');
    expect(cells('123456')).toBe('⠿');
    expect(cells('46-134')).toBe('⠨⠍');
  });

  it('scrive le 26 lettere di Louis Braille', () => {
    expect(en('abcdefghijklmnopqrstuvwxyz')).toBe('⠁⠃⠉⠙⠑⠋⠛⠓⠊⠚⠅⠇⠍⠝⠕⠏⠟⠗⠎⠞⠥⠧⠺⠭⠽⠵');
  });
});

describe('italiano', () => {
  it('usa le celle italiane per le accentate', () => {
    expect(it_('à è é ì ò ù')).toBe(['12356', '2346', '123456', '34', '346', '23456'].map(cells).join(' '));
  });

  it('segna le maiuscole con i punti 4 6, raddoppiati per la parola', () => {
    expect(it_('Roma')).toBe('⠨⠗⠕⠍⠁');
    expect(it_('ROMA')).toBe('⠨⠨⠗⠕⠍⠁');
    expect(it_('È')).toBe('⠨⠮');
    expect(it_('PCs')).toBe('⠨⠨⠏⠉⠠⠄⠎');
  });

  it('scrive i numeri con virgola decimale, punto delle migliaia e segno di lettera', () => {
    expect(it_('1.250,5')).toBe('⠼⠁⠄⠃⠑⠚⠂⠑');
    expect(it_('4b')).toBe('⠼⠙⠸⠃');
    expect(it_('4k')).toBe('⠼⠙⠅');
    expect(it_('4B')).toBe('⠼⠙⠨⠃');
  });

  it('usa la punteggiatura italiana', () => {
    expect(it_('sì? no! (ok).')).toBe('⠎⠌⠢ ⠝⠕⠖ ⠢⠕⠅⠔⠲');
    expect(it_('"ciao"')).toBe('⠦⠉⠊⠁⠕⠴');
  });
});

describe('inglese UEB grado 1', () => {
  it('scrive maiuscole, numeri e indicatore di grado 1', () => {
    expect(en('Hello, World!')).toBe('⠠⠓⠑⠇⠇⠕⠂ ⠠⠺⠕⠗⠇⠙⠖');
    expect(en('USA')).toBe('⠠⠠⠥⠎⠁');
    expect(en('3.14')).toBe('⠼⠉⠲⠁⠙');
    expect(en('1,000')).toBe('⠼⠁⠂⠚⠚⠚');
    expect(en('4b')).toBe('⠼⠙⠰⠃');
  });

  it('scrive i segni UEB e gli accenti come indicatore più lettera', () => {
    expect(en('(a) 50% & @')).toBe('⠐⠣⠁⠐⠜ ⠼⠑⠚⠨⠴ ⠈⠯ ⠈⠁');
    expect(en('café')).toBe('⠉⠁⠋⠘⠌⠑');
    expect(en('why?')).toBe('⠺⠓⠽⠦');
  });
});

describe('casi limite in scrittura', () => {
  it('lascia e segnala i caratteri senza corrispondenza, una volta sola', () => {
    expect(toBraille('a ☃ ☃ ñ', 'it')).toEqual({ text: '⠁ ☃ ☃ ñ', unknown: ['☃', 'ñ'] });
  });

  it('conserva a capo e spazi e taglia al massimo', () => {
    expect(it_('a  b\nc')).toBe('⠁  ⠃\n⠉');
    expect([...it_('a'.repeat(MAX_INPUT + 10))]).toHaveLength(MAX_INPUT);
  });
});

describe('lettura inversa', () => {
  const samples = {
    it: ['Perché così? Sì, è già tardi!', 'ROMA e PCs, 1.250,5 kg; 4b, 4K.', 'Disse: "ciao" (forse).', 'e/o a_b 20° 5% a@b.it > € lì'],
    en: ['Hello, World!', 'USA PCs 3.14, 1,000 and 4b.', 'She said “no” (twice)?', 'café naïve 50% & @ # $ – ok'],
  };

  for (const lang of ['it', 'en'] as const) {
    it(`andata e ritorno (${lang})`, () => {
      for (const s of samples[lang]) expect(fromBraille(toBraille(s, lang).text, lang)).toEqual({ text: s, unknown: [] });
    });
  }

  it('tratta la cella vuota come spazio e lascia il testo normale', () => {
    expect(fromBraille('⠁⠀⠃ xyz', 'en').text).toBe('a b xyz');
  });

  it('segnala le celle sconosciute', () => {
    expect(fromBraille('⣿', 'en')).toEqual({ text: '⣿', unknown: ['⣿'] });
  });
});

describe('disegno SVG', () => {
  it('manda a capo sugli spazi e spezza le parole troppo lunghe', () => {
    expect(wrapCells('⠁⠁⠁ ⠃⠃⠃', 5)).toEqual(['⠁⠁⠁', '⠃⠃⠃']);
    expect(wrapCells('⠁'.repeat(12), 5).map((r) => r.length)).toEqual([5, 5, 2]);
    expect(wrapCells('⠁\n\n⠃', 5)).toEqual(['⠁', '', '⠃']);
  });

  it('disegna un cerchio per ogni punto in rilievo, in millimetri', () => {
    const d = drawBraille('⠿', 10)!;
    expect([d.width, d.height]).toEqual([70, 20]);
    expect(d.dots.match(/z/g)).toHaveLength(6);
    expect(d.empty).toBe('');
    const svg = brailleSvg(d, false, 2);
    expect(svg).toContain('width="140mm" height="40mm" viewBox="0 0 70 20"');
    expect(svg).not.toContain('#999');
  });

  it('limita celle per riga e dimensione totale', () => {
    expect(drawBraille('', 30)).toBeNull();
    expect(drawBraille('abc', 30)).toBeNull();
    expect(drawBraille('⠁', 999)!.width).toBe(10 + MAX_CELLS * 6);
    expect(drawBraille('⠁'.repeat(MAX_SVG_CELLS + 40), 40)!.truncated).toBe(true);
  });
});
