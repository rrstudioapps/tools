// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  ALPHABETS, COMBINING, FANCY_STYLES, FLIP, MAX_TEXT, applyStyle, removeStyle, styleMap, type FancyStyleId,
} from './fancy-text-generator';

const ALL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const MAPPED = (Object.keys(ALPHABETS) as (keyof typeof ALPHABETS)[]);
const len = (s: string): number => Array.from(s).length;

describe('mappe', () => {
  it('ogni alfabeto ha 26 + 26 caratteri e 0 o 10 cifre', () => {
    for (const id of MAPPED) {
      const a = ALPHABETS[id];
      expect(len(a.upper), id).toBe(26);
      expect(len(a.lower), id).toBe(26);
      expect([0, 10], id).toContain(len(a.digits));
    }
    expect(len(FLIP.upper)).toBe(26);
    expect(len(FLIP.lower)).toBe(26);
    expect(len(FLIP.digits)).toBe(10);
  });

  it('nessun carattere mancante: ogni lettera e cifra A-Za-z0-9 ha una corrispondenza (o resta se la classe è invariata)', () => {
    for (const style of FANCY_STYLES) {
      if (style.kind === 'combine') continue;
      const map = styleMap(style.id)!;
      for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz') {
        expect(map.get(c), `${style.id} ${c}`).toBeTruthy();
      }
      const digitsChanged = style.id === 'upsideDown' || len(ALPHABETS[style.id as keyof typeof ALPHABETS].digits) === 10;
      for (const c of '0123456789') expect(map.has(c), `${style.id} ${c}`).toBe(digitsChanged);
    }
  });

  it('niente caratteri di sostituzione o di controllo nelle mappe', () => {
    for (const style of FANCY_STYLES) {
      if (style.kind === 'combine') continue;
      for (const to of styleMap(style.id)!.values()) {
        expect(to).not.toContain('�');
        expect(to).not.toMatch(/\p{C}/u);
      }
    }
  });

  it('negli stili con le lettere l’output non è ASCII (tranne le lettere che restano uguali)', () => {
    for (const id of MAPPED) {
      if (id === 'smallCaps') continue; // x resta x
      expect(applyStyle('Hello', id)).not.toMatch(/[A-Za-z]/);
    }
  });

  it('riferimenti noti', () => {
    expect(applyStyle('Abc', 'bold')).toBe('𝐀𝐛𝐜');
    expect(applyStyle('h', 'italic')).toBe('ℎ');
    expect(applyStyle('BEF', 'script')).toBe('ℬℰℱ');
    expect(applyStyle('CHRZ', 'fraktur')).toBe('ℭℌℜℨ');
    expect(applyStyle('CHNPQRZ', 'doubleStruck')).toBe('ℂℍℕℙℚℝℤ');
    expect(applyStyle('09', 'circled')).toBe('⓪⑨');
    expect(applyStyle('Hello', 'upsideDown')).toBe('ollǝH');
    expect(applyStyle('ab', 'underline')).toBe('a̲b̲');
  });

  it('i code point sono quelli dei blocchi Unicode (contigui dove il blocco è completo)', () => {
    const cp = (s: string): number[] => Array.from(s).map((c) => c.codePointAt(0)!);
    expect(cp(ALPHABETS.bold.upper)[0]).toBe(0x1d400);
    expect(cp(ALPHABETS.bold.lower)[25]).toBe(0x1d433);
    expect(cp(ALPHABETS.monospace.digits)[9]).toBe(0x1d7ff);
    expect(cp(ALPHABETS.sans.lower)[0]).toBe(0x1d5ba);
    expect(cp(ALPHABETS.circled.lower)[25]).toBe(0x24e9);
  });
});

describe('applyStyle', () => {
  it('lascia invariati punteggiatura, spazi, accenti ed emoji', () => {
    expect(applyStyle('à, è! 😀 — ?', 'bold')).toBe('à, è! 😀 — ?');
    expect(applyStyle('1 2', 'italic')).toBe('1 2');
  });

  it('squared e maiuscoletto non distinguono il caso', () => {
    expect(applyStyle('aB', 'squared')).toBe(applyStyle('Ab', 'squared'));
    expect(applyStyle('abc', 'smallCaps')).toBe('ᴀʙᴄ');
    expect(applyStyle('ABC', 'smallCaps')).toBe('ᴀʙᴄ');
  });

  it('capovolto inverte l’ordine riga per riga', () => {
    expect(applyStyle('ab\ncd', 'upsideDown')).toBe('qɐ\npɔ');
  });

  it('combinanti: non toccano spazi, a capo e segni già combinanti', () => {
    expect(applyStyle('a b\nc', 'strikethrough')).toBe('a̶ b̶\nc̶');
    expect(applyStyle('a̶', 'strikethrough')).toBe('a̶');
    expect(applyStyle('é', 'underline')).toBe('é̲');
  });

  it('testo vuoto e testo troppo lungo', () => {
    for (const s of FANCY_STYLES) expect(applyStyle('', s.id)).toBe('');
    expect(len(applyStyle('a'.repeat(MAX_TEXT + 50), 'bold'))).toBe(MAX_TEXT);
  });
});

describe('emoji composte e punteggiatura', () => {
  it('capovolto non spezza bandiere, famiglie e toni della pelle', () => {
    expect(applyStyle('a🇮🇹👍🏽👨‍👩‍👧', 'upsideDown')).toBe('👨‍👩‍👧👍🏽🇮🇹ɐ');
  });
  it('barrato e sottolineato non entrano dentro le emoji composte', () => {
    expect(applyStyle('🇮🇹👨‍👩‍👧', 'underline')).toBe('🇮🇹\u0332👨‍👩‍👧\u0332');
  });
  it('capovolto: parentesi e punteggiatura si ribaltano', () => {
    expect(applyStyle('(a)!', 'upsideDown')).toBe('¡(ɐ)');
    expect(applyStyle('a, b?', 'upsideDown')).toBe("¿q 'ɐ");
    expect(removeStyle(applyStyle('(ok) [1], done.', 'upsideDown'), 'upsideDown')).toBe('(ok) [1], done.');
  });
});

describe('reversibilità', () => {
  it('gli stili iniettivi tornano al testo originale', () => {
    const ids: FancyStyleId[] = ['bold', 'italic', 'boldItalic', 'sans', 'monospace', 'script', 'fraktur', 'doubleStruck', 'circled', 'upsideDown', 'strikethrough', 'underline'];
    for (const id of ids) {
      const text = `${ALL} ok`;
      expect(removeStyle(applyStyle(text, id), id), id).toBe(text);
    }
  });

  it('capovolto: le immagini sono tutte distinte (mappa invertibile)', () => {
    const images = [...styleMap('upsideDown')!.values()];
    expect(new Set(images).size).toBe(images.length);
  });

  it('squared e maiuscoletto tornano al testo a meno del caso', () => {
    expect(removeStyle(applyStyle('Hello World 12', 'squared'), 'squared')).toBe('HELLO WORLD 12');
    expect(removeStyle(applyStyle('quiz', 'smallCaps'), 'smallCaps')).toBe('QUIZ');
  });

  it('il segno dei combinanti è quello previsto', () => {
    expect(COMBINING.strikethrough).toBe('̶');
    expect(COMBINING.underline).toBe('̲');
  });
});
