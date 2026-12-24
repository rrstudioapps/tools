// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  affixLines, displayWidth, graphemes, joinLines, maxLineWidth, parseCount, unescapeSeparator, wrapText,
  type AffixOptions, type JoinOptions, type WrapOptions,
} from './text-wrapper';

const W: WrapOptions = { width: 10, wide: true, breakWords: true, reflow: true, indent: 0, hanging: 0 };
const J: JoinOptions = { separator: ' ', trim: true, skipEmpty: true, keepParagraphs: false };
const A: AffixOptions = { prefix: '', suffix: '', add: 0, tab: false, remove: 0, skipEmpty: false };

describe('larghezza', () => {
  it('segue East Asian Width: larghi 2, mezza larghezza 1', () => {
    expect(displayWidth('abc', true)).toBe(3);
    expect(displayWidth('\u4e00', true)).toBe(2); // ideogramma (W)
    expect(displayWidth('\uff21', true)).toBe(2); // A a larghezza piena (F)
    expect(displayWidth('\uff71', true)).toBe(1); // katakana a mezza larghezza (H)
    expect(displayWidth('한', true)).toBe(2);
    expect(displayWidth('é€', true)).toBe(2);
  });

  it('conta un grafema per emoji composte e combinanti', () => {
    expect(displayWidth('👨‍👩‍👧', true)).toBe(2);
    expect(displayWidth('🇮🇹', true)).toBe(2);
    expect(displayWidth('❤️', true)).toBe(2);
    expect(displayWidth('e\u0301', true)).toBe(1);
    expect(displayWidth('\u200b', true)).toBe(0);
    expect(graphemes('👨‍👩‍👧a')).toHaveLength(2);
  });

  it('senza caratteri larghi ogni grafema vale 1', () => {
    expect(displayWidth('漢字🙂', false)).toBe(3);
    expect(maxLineWidth('a\nabcd\n', false)).toBe(4);
  });
});

describe('a capo', () => {
  it('va a capo fra le parole entro la larghezza', () => {
    expect(wrapText('the quick brown fox jumps over', W)).toBe('the quick\nbrown fox\njumps over');
  });

  it('conserva i paragrafi e unisce o mantiene le righe', () => {
    expect(wrapText('aaa\nbbb\n\nccc', W)).toBe('aaa bbb\n\nccc');
    expect(wrapText('aaa\nbbb\r\nccc', { ...W, reflow: false })).toBe('aaa\nbbb\nccc');
    expect(wrapText('', W)).toBe('');
  });

  it('spezza o lascia intere le parole troppo lunghe', () => {
    expect(wrapText('ab abcdefghijklm', { ...W, width: 5 })).toBe('ab\nabcde\nfghij\nklm');
    expect(wrapText('ab abcdefghijklm', { ...W, width: 5, breakWords: false })).toBe('ab\nabcdefghijklm');
  });

  it('applica rientro della prima riga e rientro sporgente', () => {
    expect(wrapText('uno due tre quattro', { ...W, indent: 2 })).toBe('  uno due\ntre\nquattro');
    expect(wrapText('uno due tre quattro', { ...W, hanging: 3 })).toBe('uno due\n   tre\n   quattro');
    for (const l of wrapText('x'.repeat(30), { ...W, indent: 4, hanging: 2 }).split('\n')) expect(l.length).toBeLessThanOrEqual(10);
  });

  it('va a capo fra i caratteri CJK senza far iniziare una riga con la punteggiatura', () => {
    expect(wrapText('漢字漢字漢字', { ...W, width: 6 })).toBe('漢字漢\n字漢字');
    expect(wrapText('漢字漢。字', { ...W, width: 6 })).toBe('漢字\n漢。字');
    expect(wrapText('漢字\n漢字', W)).toBe('漢字漢字');
  });

  it('non spezza agli spazi unificatori', () => {
    expect(wrapText('aaaa 10\u00a0km', { ...W, width: 9 })).toBe('aaaa\n10\u00a0km');
  });

  it('giustifica tutte le righe tranne l’ultima del paragrafo', () => {
    expect(wrapText('a bb c dddddddd ee', W, true)).toBe('a   bb   c\ndddddddd\nee');
    expect(wrapText('aa bb cc dd', { ...W, width: 7 }, true)).toBe('aa   bb\ncc dd');
  });
});

describe('unione righe', () => {
  it('unisce con il separatore scelto', () => {
    expect(joinLines(' a \n\n b \n', J)).toBe('a b');
    expect(joinLines('a\nb', { ...J, separator: ', ' })).toBe('a, b');
    expect(joinLines('a\n\nb', { ...J, skipEmpty: false, separator: ';' })).toBe('a;;b');
    expect(joinLines(' a\nb ', { ...J, trim: false, separator: '' })).toBe(' ab ');
  });

  it('tiene i paragrafi separati', () => {
    expect(joinLines('a\nb\n\n\nc\nd', { ...J, keepParagraphs: true })).toBe('a b\n\nc d');
  });

  it('interpreta le sequenze del separatore', () => {
    expect(unescapeSeparator('\\n')).toBe('\n');
    expect(unescapeSeparator('\\t|')).toBe('\t|');
    expect(unescapeSeparator('\\\\n')).toBe('\\n');
    expect(unescapeSeparator('\\x')).toBe('\\x');
  });
});

describe('rientri, prefisso e suffisso', () => {
  it('aggiunge a ogni riga', () => {
    expect(affixLines('a\nb', { ...A, prefix: '> ', suffix: ';' })).toBe('> a;\n> b;');
    expect(affixLines('a', { ...A, add: 2 })).toBe('  a');
    expect(affixLines('a', { ...A, add: 1, tab: true })).toBe('\ta');
  });

  it('toglie il rientro fino al massimo indicato', () => {
    expect(affixLines('    a\n b\nc', { ...A, remove: 2 })).toBe('  a\nb\nc');
  });

  it('può saltare le righe vuote', () => {
    expect(affixLines('a\n\nb', { ...A, prefix: '- ', skipEmpty: true })).toBe('- a\n\n- b');
    expect(affixLines('a\n', { ...A, prefix: '- ' })).toBe('- a\n- ');
  });
});

describe('parseCount', () => {
  it('accetta solo interi nell’intervallo', () => {
    expect(parseCount('72', 1, 1000)).toBe(72);
    for (const bad of ['', '0', '1001', '-3', '7,5', 'abc']) expect(parseCount(bad, 1, 1000)).toBeNull();
  });
});
