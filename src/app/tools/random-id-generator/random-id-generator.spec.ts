// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  PRESET_ALPHABETS, below, collisionProbability, entropyBits, formatSci, generateId, generateIds, idsForProbability, parseAlphabet,
  parseIntStrict, validateSizes, type U32,
} from './random-id-generator';

/** Sorgente ripetibile (mulberry32). */
function seeded(seed: number): U32 {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

describe('preset', () => {
  it('hanno le dimensioni attese e nessun doppione', () => {
    const sizes = { urlsafe: 64, numbers: 10, hex: 16, alnum: 62, unambiguous: 57, base58: 58 };
    for (const [k, n] of Object.entries(sizes)) {
      const a = PRESET_ALPHABETS[k as keyof typeof sizes];
      expect(Array.from(a).length).toBe(n);
      expect(new Set(a).size).toBe(n);
    }
  });
  it('senza ambigui e Base58 escludono 0 O I l', () => {
    for (const k of ['unambiguous', 'base58'] as const) expect(PRESET_ALPHABETS[k]).not.toMatch(/[0OIl]/);
    expect(PRESET_ALPHABETS.unambiguous).not.toContain('1');
  });
});

describe('parseAlphabet', () => {
  it('toglie i doppioni e li conta', () => {
    const r = parseAlphabet('aabbc');
    expect(r).toEqual({ ok: true, value: { symbols: ['a', 'b', 'c'], duplicates: 2 } });
  });
  it('conta i caratteri Unicode, non le unità UTF-16', () => {
    const r = parseAlphabet('😀😁😀');
    expect(r.ok && r.value.symbols).toEqual(['😀', '😁']);
  });
  it('rifiuta alfabeti troppo piccoli, troppo grandi e con spazi', () => {
    expect(parseAlphabet('aaaa')).toEqual({ ok: false, error: 'small' });
    expect(parseAlphabet('')).toEqual({ ok: false, error: 'small' });
    expect(parseAlphabet('a b')).toEqual({ ok: false, error: 'space' });
    expect(parseAlphabet('a\nb')).toEqual({ ok: false, error: 'space' });
    const big = Array.from({ length: 300 }, (_, i) => String.fromCodePoint(0x4e00 + i)).join('');
    expect(parseAlphabet(big)).toEqual({ ok: false, error: 'big' });
  });
});

describe('below (senza distorsione)', () => {
  it('scarta i valori nella coda che darebbero distorsione', () => {
    // range 3: limite = 2^32 - (2^32 % 3) = 4294967295; 4294967295 va scartato
    const seq = [4294967295, 4294967295, 7];
    let i = 0;
    expect(below(3, () => seq[i++])).toBe(1);
    expect(i).toBe(3);
  });
  it('con range potenza di due non scarta nulla', () => {
    let calls = 0;
    below(16, () => (calls++, 4294967295));
    expect(calls).toBe(1);
  });
  it('distribuzione uniforme su 10 simboli', () => {
    const u = seeded(7);
    const counts = new Array(10).fill(0);
    const N = 50000;
    for (let i = 0; i < N; i++) counts[below(10, u)]++;
    for (const c of counts) expect(Math.abs(c - N / 10)).toBeLessThan(N / 10 * 0.06);
  });
  it('range 1 restituisce sempre 0', () => {
    expect(below(1, () => 123)).toBe(0);
  });
});

describe('generateId', () => {
  it('rispetta lunghezza e alfabeto', () => {
    const symbols = Array.from(PRESET_ALPHABETS.base58);
    const ids = generateIds(symbols, 21, 50, seeded(3));
    expect(ids).toHaveLength(50);
    for (const id of ids) {
      expect(id).toHaveLength(21);
      expect(id).toMatch(/^[1-9A-HJ-NP-Za-km-z]+$/);
    }
  });
  it('conta i simboli Unicode, non le unità UTF-16', () => {
    expect(Array.from(generateId(['😀', '😁'], 8, seeded(1)))).toHaveLength(8);
  });
  it('con la sorgente reale produce ID diversi', () => {
    const symbols = Array.from(PRESET_ALPHABETS.urlsafe);
    expect(generateId(symbols, 21)).not.toBe(generateId(symbols, 21));
  });
  it('è deterministica con la stessa sorgente', () => {
    const s = Array.from(PRESET_ALPHABETS.hex);
    expect(generateId(s, 16, seeded(9))).toBe(generateId(s, 16, seeded(9)));
  });
});

describe('entropia', () => {
  it('valori noti', () => {
    expect(entropyBits(16, 32)).toBe(128);
    expect(entropyBits(2, 10)).toBe(10);
    expect(entropyBits(64, 21)).toBe(126);
    expect(entropyBits(10, 6)).toBeCloseTo(19.93, 2);
    expect(entropyBits(58, 22)).toBeCloseTo(128.9, 1);
  });
});

describe('collisione (paradosso del compleanno)', () => {
  it('23 persone su 365 giorni: circa 50,0 %', () => {
    // alfabeto di 365 simboli non ammesso dall'app, ma la formula è la stessa: size^length = 365 con length 1
    expect(collisionProbability(365, 1, 23)).toBeGreaterThan(0.49);
    expect(collisionProbability(365, 1, 23)).toBeLessThan(0.51);
  });
  it('0 e 1 ID non collidono', () => {
    expect(collisionProbability(10, 6, 0)).toBe(0);
    expect(collisionProbability(10, 6, 1)).toBe(0);
  });
  it('tre cifre decimali e 100 ID: probabilità molto alta', () => {
    expect(collisionProbability(10, 3, 100)).toBeGreaterThan(0.99);
  });
  it('non perde precisione con probabilità minuscole', () => {
    // 1e6 ID, 2^128 combinazioni: ≈ 1,5e-27
    const p = collisionProbability(16, 32, 1e6);
    expect(p).toBeGreaterThan(1e-27);
    expect(p).toBeLessThan(2e-27);
  });
  it('non va in overflow con spazi enormi', () => {
    expect(collisionProbability(256, 256, 1e18)).toBe(0);
  });
  it('cresce con il numero di ID', () => {
    expect(collisionProbability(62, 8, 1e6)).toBeLessThan(collisionProbability(62, 8, 1e7));
  });
  it('idsForProbability è l\'inverso approssimato', () => {
    const n = idsForProbability(16, 8, 0.5);
    expect(n).toBeCloseTo(Math.sqrt(2 * 16 ** 8 * Math.LN2), 0);
    expect(collisionProbability(16, 8, n)).toBeCloseTo(0.5, 2);
  });
});

describe('formattazione e validazione', () => {
  it('formatSci', () => {
    expect(formatSci(5)).toBe('5');
    expect(formatSci(3.2e12)).toBe('3.2×10^12');
    expect(formatSci(1e9)).toBe('1×10^9');
    expect(formatSci(Infinity)).toBe('∞');
  });
  it('parseIntStrict accetta separatori e rifiuta il resto', () => {
    expect(parseIntStrict('1.000.000')).toBe(1000000);
    expect(parseIntStrict(' 42 ')).toBe(42);
    expect(parseIntStrict('')).toBeNaN();
    expect(parseIntStrict('12a')).toBeNaN();
    expect(parseIntStrict('-5')).toBeNaN();
  });
  it('validateSizes', () => {
    expect(validateSizes({ length: 21, count: 5, population: 1e6 })).toBeNull();
    expect(validateSizes({ length: 0, count: 5, population: 1e6 })).toBe('length');
    expect(validateSizes({ length: 257, count: 5, population: 1e6 })).toBe('length');
    expect(validateSizes({ length: 21, count: 1001, population: 1e6 })).toBe('count');
    expect(validateSizes({ length: 21, count: NaN, population: 1e6 })).toBe('count');
    expect(validateSizes({ length: 21, count: 5, population: 0 })).toBe('population');
    expect(validateSizes({ length: 21, count: 5, population: 1e19 })).toBe('population');
  });
});
