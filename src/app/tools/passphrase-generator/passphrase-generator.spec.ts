// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  DEFAULTS, MAX_COUNT, MAX_WORDS, SYMBOLS, WORDLISTS, below, crackTime, entropyBits, formatNumber, generateMany, generatePassphrase, validate, validateCount,
  type Options,
} from './passphrase-generator';

/** Sorgente a sequenza fissa (si ripete). */
const seq = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++ % xs.length];
};

describe('liste di parole', () => {
  for (const lang of ['it', 'en'] as const) {
    it(`${lang}: 1024 parole uniche, 4-8 lettere minuscole senza accenti`, () => {
      const list = WORDLISTS[lang];
      expect(list.length).toBe(1024);
      expect(new Set(list).size).toBe(1024);
      for (const w of list) expect(w).toMatch(/^[a-z]{4,8}$/);
      expect(Math.log2(list.length)).toBe(10);
    });
  }
  it('nessuna parola in comune tra le due liste che crei ambiguità di lingua non è richiesta, ma nessun doppione dentro ciascuna', () => {
    for (const list of Object.values(WORDLISTS)) expect(new Set(list.map((w) => w.toLowerCase())).size).toBe(list.length);
  });
});

describe('below (scarto)', () => {
  it('scarta i valori della coda che darebbero distorsione', () => {
    // range 3: 2^32 % 3 = 1, quindi 2^32 - 1 va scartato
    expect(below(3, seq(2 ** 32 - 1, 7))).toBe(7 % 3);
    expect(below(1000, seq(2 ** 32 - 1, 5))).toBe(5);
  });
  it('range 1024 non scarta mai e usa i 10 bit bassi', () => {
    expect(below(1024, seq(0))).toBe(0);
    expect(below(1024, seq(2 ** 32 - 1))).toBe(1023);
    expect(below(1024, seq(1025))).toBe(1);
  });
  it('range 1 senza consumare la sorgente', () => {
    expect(below(1, () => { throw new Error('non deve leggere'); })).toBe(0);
  });
  it('distribuzione uniforme su 10 valori (campione ampio)', () => {
    const counts = new Array<number>(10).fill(0);
    for (let i = 0; i < 10000; i++) counts[below(10)]++;
    for (const c of counts) expect(c).toBeGreaterThan(800);
  });
});

describe('generazione', () => {
  const o: Options = { ...DEFAULTS, words: 3, lang: 'en', separator: '-' };
  it('usa gli indici estratti, nell\'ordine', () => {
    const l = WORDLISTS.en;
    expect(generatePassphrase(o, seq(0, 1, 1023))).toBe(`${l[0]}-${l[1]}-${l[1023]}`);
  });
  it('maiuscola, separatore vuoto o lungo', () => {
    const l = WORDLISTS.it;
    const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
    expect(generatePassphrase({ ...o, lang: 'it', capitalize: true, separator: '' }, seq(0, 1, 2))).toBe(cap(l[0]) + cap(l[1]) + cap(l[2]));
    expect(generatePassphrase({ ...o, lang: 'it', separator: ' · ' }, seq(0, 1, 2))).toBe(`${l[0]} · ${l[1]} · ${l[2]}`);
  });
  it('cifra e simbolo in coda', () => {
    const l = WORDLISTS.en;
    expect(generatePassphrase({ ...o, number: true, symbol: true }, seq(0, 0, 0, 7, 2))).toBe(`${l[0]}-${l[0]}-${l[0]}7${SYMBOLS[2]}`);
    expect(generatePassphrase({ ...o, symbol: true }, seq(0, 0, 0, 7))).toBe(`${l[0]}-${l[0]}-${l[0]}${SYMBOLS[7]}`);
  });
  it('più frasi in una volta, diverse tra loro', () => {
    const r = generateMany({ ...o, words: 6 }, 20);
    expect(r).toHaveLength(20);
    expect(new Set(r).size).toBe(20);
  });
  it('la frase ha il numero di parole chiesto e solo caratteri attesi', () => {
    for (const lang of ['it', 'en'] as const) {
      const p = generatePassphrase({ ...DEFAULTS, lang, words: MAX_WORDS, separator: '-' });
      expect(p.split('-')).toHaveLength(MAX_WORDS);
      expect(p).toMatch(/^[a-z-]+$/);
    }
  });
});

describe('entropia (formula: parole × 10 + log2(10) cifra + 3 simbolo)', () => {
  const base: Options = { ...DEFAULTS, words: 6 };
  it('10 bit per parola', () => {
    for (const lang of ['it', 'en'] as const) for (let w = 3; w <= 12; w++) expect(entropyBits({ ...base, lang, words: w })).toBe(w * 10);
  });
  it('cifra e simbolo', () => {
    expect(entropyBits({ ...base, number: true })).toBeCloseTo(60 + Math.log2(10), 10);
    expect(entropyBits({ ...base, symbol: true })).toBe(63);
    expect(entropyBits({ ...base, number: true, symbol: true })).toBeCloseTo(63 + Math.log2(10), 10);
  });
  it('maiuscola e separatore non aggiungono bit', () => {
    expect(entropyBits({ ...base, capitalize: true, separator: '#' })).toBe(60);
  });
});

describe('tempo di forzatura', () => {
  it('a 10^10 e 10^12 tentativi al secondo', () => {
    // 60 bit: 2^59 / 1e10 ≈ 5,76e7 s ≈ 1,8 anni
    const a = crackTime(60, 1e10);
    expect(a.unit).toBe('years');
    expect(a.value).toBeCloseTo(2 ** 59 / 1e10 / (365.25 * 86400), 6);
    const b = crackTime(60, 1e12);
    expect(b.unit).toBe('days'); // 100 volte più veloce: ≈ 6,7 giorni
    expect(b.value * 86400).toBeCloseTo((a.value * 365.25 * 86400) / 100, 3);
  });
  it('unità e soglie', () => {
    expect(crackTime(30, 1e10).unit).toBe('instant');
    expect(crackTime(40, 1e10).unit).toBe('seconds'); // 2^39/1e10 = 55 s
    expect(crackTime(44, 1e10).unit).toBe('minutes'); // ≈ 878 s
    expect(crackTime(50, 1e10).unit).toBe('hours'); // ≈ 56 258 s
    expect(crackTime(56, 1e10).unit).toBe('days'); // ≈ 3,6e6 s
    expect(crackTime(120, 1e12).value).toBeGreaterThan(1e15);
  });
  it('formato dei numeri', () => {
    expect(formatNumber(1.84)).toBe('1.8');
    expect(formatNumber(1234)).toBe('1.2×10^3');
    expect(formatNumber(3.2e12)).toBe('3.2×10^12');
    expect(formatNumber(Infinity)).toBe('∞');
  });
});

describe('validazione', () => {
  it('numero di parole 3-12', () => {
    expect(validate({ ...DEFAULTS, words: 2 })).toBe('words');
    expect(validate({ ...DEFAULTS, words: 13 })).toBe('words');
    expect(validate({ ...DEFAULTS, words: 4.5 })).toBe('words');
    expect(validate({ ...DEFAULTS, words: NaN })).toBe('words');
    expect(validate({ ...DEFAULTS, words: 3 })).toBeNull();
    expect(validate({ ...DEFAULTS, words: 12 })).toBeNull();
  });
  it('separatore: fino a 5 caratteri, niente controlli', () => {
    expect(validate({ ...DEFAULTS, separator: '' })).toBeNull();
    expect(validate({ ...DEFAULTS, separator: '12345' })).toBeNull();
    expect(validate({ ...DEFAULTS, separator: '123456' })).toBe('separator');
    expect(validate({ ...DEFAULTS, separator: '\n' })).toBe('separator');
  });
  it('quante frasi: 1-20', () => {
    expect(validateCount(0)).toBe('count');
    expect(validateCount(MAX_COUNT + 1)).toBe('count');
    expect(validateCount(1.5)).toBe('count');
    expect(validateCount(20)).toBeNull();
  });
});
