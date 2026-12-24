// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ALL_SYMBOLS, GROUP_IDS, cssEscape, htmlEntity, macShortcut, searchSymbols, unicodeCode, windowsAlt } from './special-characters';

const chars = (q: string, g: Parameters<typeof searchSymbols>[1] = 'all') => searchSymbols(q, g).map((s) => s.char);

describe('elenco', () => {
  it('non ha doppioni e ha sempre i due nomi', () => {
    expect(new Set(ALL_SYMBOLS.map((s) => s.char)).size).toBe(ALL_SYMBOLS.length);
    for (const s of ALL_SYMBOLS) {
      expect([...s.char]).toHaveLength(1);
      expect(s.it && s.en).toBeTruthy();
    }
    expect(GROUP_IDS.every((g) => chars('', g).length > 0)).toBe(true);
  });
});

describe('codici', () => {
  it('scrive Unicode, entità ed escape CSS', () => {
    expect(unicodeCode('→')).toBe('U+2192');
    expect(unicodeCode('©')).toBe('U+00A9');
    expect(htmlEntity('→')).toBe('&rarr;');
    expect(htmlEntity('©')).toBe('&copy;');
    expect(htmlEntity('₿')).toBe('&#8383;');
    expect(cssEscape('€')).toBe('\\20AC');
  });

  it('dà i codici Alt di Windows-1252', () => {
    expect(windowsAlt('€')).toBe('Alt+0128');
    expect(windowsAlt('—')).toBe('Alt+0151');
    expect(windowsAlt('©')).toBe('Alt+0169');
    expect(windowsAlt('È')).toBe('Alt+0200');
    expect(windowsAlt('→')).toBeNull();
  });

  it('dà le scorciatoie Mac della tastiera USA', () => {
    expect(macShortcut('©')).toBe('⌥+G');
    expect(macShortcut('€')).toBe('⌥+⇧+2');
    expect(macShortcut('è')).toBe('⌥+` → E');
    expect(macShortcut('É')).toBe('⌥+E → ⇧+E');
    expect(macShortcut('ñ')).toBe('⌥+N → N');
    expect(macShortcut('→')).toBeNull();
    expect(macShortcut('≠')).toBe('⌥+=');
  });
});

describe('ricerca', () => {
  it('cerca per nome italiano e inglese, senza accenti né maiuscole', () => {
    expect(chars('freccia destra')).toContain('→');
    expect(chars('Right Arrow')).toContain('→');
    expect(chars('piu meno')).toEqual(['±']);
    expect(chars('euro')).toEqual(['€']);
  });

  it('cerca per carattere, codice ed entità', () => {
    expect(chars('→')).toEqual(['→']);
    expect(chars('U+2192')).toEqual(['→']);
    expect(chars('00a9')).toEqual(['©']);
    expect(chars('&rarr;')).toEqual(['→']);
  });

  it('rispetta il gruppo e non trova ciò che non c\'è', () => {
    expect(chars('delta', 'greek')).toEqual(['δ', 'Δ']);
    expect(chars('zzzz')).toEqual([]);
    expect(chars('   ')).toHaveLength(ALL_SYMBOLS.length);
  });
});
