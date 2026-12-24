// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  Color, SERIES, decodeBands, decodeSmd, divider, encodeBands, formatSI, inParallel, inSeries, ledResistor,
  nearestStandard, parseList, parseSI, solveOhm,
} from './resistor-ohm-calculator';

describe('parseSI', () => {
  it('prefissi, unità e notazione RKM', () => {
    expect(parseSI('4,7k', 'it')).toBe(4700);
    expect(parseSI('4.7 kΩ', 'en')).toBe(4700);
    expect(parseSI('4k7', 'it')).toBe(4700);
    expect(parseSI('4R7', 'it')).toBe(4.7);
    expect(parseSI('20 mA', 'it')).toBe(0.02);
    expect(parseSI('2M', 'it')).toBe(2e6);
    expect(parseSI('100 ohm', 'en')).toBe(100);
    expect(parseSI('4.700', 'it')).toBe(4700);
  });
  it('rifiuta testo, negativi e vuoto', () => {
    for (const s of ['', 'abc', '-5', 'k', '1,2,3']) expect(parseSI(s, 'it')).toBeNull();
  });
  it('formatta con il prefisso', () => {
    expect(formatSI(4700, 'Ω', 'it')).toBe('4,7 kΩ');
    expect(formatSI(0.02, 'A', 'en')).toBe('20 mA');
    expect(formatSI(0, 'Ω', 'it')).toBe('0 Ω');
    expect(formatSI(999999, 'Ω', 'en')).toBe('1 MΩ');
  });
});

describe('codice colori', () => {
  it('4, 5 e 6 bande', () => {
    expect(decodeBands(['yellow', 'violet', 'red', 'gold'])).toMatchObject({ ohms: 4700, tolerance: 5, min: 4465, max: 4935, tempco: null });
    expect(decodeBands(['brown', 'black', 'black', 'red', 'brown'])).toMatchObject({ ohms: 10000, tolerance: 1 });
    expect(decodeBands(['red', 'red', 'black', 'black', 'brown', 'red'])).toMatchObject({ ohms: 220, tempco: 50 });
    expect(decodeBands(['green', 'blue', 'gold', 'none'])).toMatchObject({ ohms: 5.6, tolerance: 20 });
  });
  it('rifiuta colori fuori posto e numeri di bande diversi', () => {
    expect(decodeBands(['gold', 'violet', 'red', 'gold'])).toBeNull();
    expect(decodeBands(['red', 'red', 'red', 'white'])).toBeNull();
    expect(decodeBands(['red', 'red', 'red'])).toBeNull();
  });
  it('verso opposto', () => {
    const c = (ohms: number, n: 4 | 5 | 6) => {
      const r = encodeBands(ohms, n, 'gold', 'brown');
      return r.ok ? r.colors.join(' ') : r.error;
    };
    expect(c(4700, 4)).toBe('yellow violet red gold');
    expect(c(4700, 5)).toBe('yellow violet black brown gold');
    expect(c(4750, 6)).toBe('yellow violet green brown gold brown');
    expect(c(0.47, 4)).toBe('yellow violet silver gold');
    expect(c(0.05, 4)).toBe('black green silver gold');
    expect(c(4750, 4)).toBe('digits');
    expect(c(1e12, 4)).toBe('range');
    expect(c(0.001, 4)).toBe('range');
    expect(c(0, 4)).toBe('range');
  });
  it('andata e ritorno su tutta la E24', () => {
    for (const v of SERIES.E24) {
      const r = encodeBands(v * 10, 4, 'gold', 'brown');
      expect(r.ok && decodeBands(r.colors as Color[])?.ohms).toBe(v * 10);
    }
  });
});

describe('serie E', () => {
  it('valori della IEC 60063', () => {
    expect(SERIES.E12).toEqual([100, 120, 150, 180, 220, 270, 330, 390, 470, 560, 680, 820]);
    expect(SERIES.E96).toHaveLength(96);
    expect(SERIES.E96.slice(0, 6)).toEqual([100, 102, 105, 107, 110, 113]);
    expect(SERIES.E96.slice(-4)).toEqual([909, 931, 953, 976]);
    for (const v of [187, 332, 475, 499, 681, 825]) expect(SERIES.E96).toContain(v);
  });
  it('più vicino, sotto e sopra, anche fra due decadi', () => {
    expect(nearestStandard(5000, 'E12')).toMatchObject({ below: 4700, above: 5600, nearest: 4700 });
    expect(nearestStandard(99, 'E24')).toMatchObject({ below: 91, above: 100, nearest: 100 });
    expect(nearestStandard(470, 'E24')).toMatchObject({ below: 470, above: 470, error: 0 });
    expect(nearestStandard(0, 'E24')).toBeNull();
    expect(nearestStandard(1e12, 'E24')).toBeNull();
  });
});

describe('SMD', () => {
  it('cifre, R ed EIA-96', () => {
    expect(decodeSmd('472')).toEqual({ kind: 'three', ohms: 4700 });
    expect(decodeSmd('4702')).toEqual({ kind: 'four', ohms: 47000 });
    expect(decodeSmd('100')).toEqual({ kind: 'three', ohms: 10 });
    expect(decodeSmd('4r7')).toEqual({ kind: 'decimal', ohms: 4.7 });
    expect(decodeSmd('R047')).toEqual({ kind: 'decimal', ohms: 0.047 });
    expect(decodeSmd('01C')).toEqual({ kind: 'eia96', ohms: 10000 });
    expect(decodeSmd('68X')).toEqual({ kind: 'eia96', ohms: 49.9 });
    expect(decodeSmd('47R')).toEqual({ kind: 'eia96', ohms: 3.01, alt: 47 });
    expect(decodeSmd('000')).toEqual({ kind: 'jumper', ohms: 0 });
  });
  it('sigle non valide', () => {
    for (const s of ['', 'R', '12', '97A', '00A', 'ABC', '12345', '4R7R']) expect(decodeSmd(s)).toBeNull();
  });
});

describe('Ohm, combinazioni, partitore, LED', () => {
  const none = { v: null, i: null, r: null, p: null };
  it('tutte le coppie danno lo stesso circuito', () => {
    const full = { v: 12, i: 0.5, r: 24, p: 6 };
    const keys = ['v', 'i', 'r', 'p'] as const;
    for (const a of keys) {
      for (const b of keys) {
        if (a === b) continue;
        const r = solveOhm({ ...none, [a]: full[a], [b]: full[b] })!;
        for (const k of keys) expect(r[k]).toBeCloseTo(full[k], 9);
      }
    }
  });
  it('servono due grandezze positive', () => {
    expect(solveOhm({ ...none, v: 1 })).toBeNull();
    expect(solveOhm({ v: 1, i: 1, r: 1, p: null })).toBeNull();
    expect(solveOhm({ ...none, v: 0, i: 1 })).toBeNull();
  });
  it('serie e parallelo', () => {
    expect(parseList('100 220;4k7+1,5', 'it')).toEqual([100, 220, 4700, 1.5]);
    expect(parseList('', 'it')).toBeNull();
    expect(parseList('100 x', 'it')).toBeNull();
    expect(parseList('1 '.repeat(101), 'it')).toBeNull();
    expect(inSeries([100, 220])).toBe(320);
    expect(inParallel([100, 100])).toBe(50);
    expect(inParallel([100, 0])).toBe(0);
  });
  it('partitore', () => {
    expect(divider(12, 1000, 2000)).toMatchObject({ vout: 8, i: 0.004 });
    expect(divider(5, 0, 0)).toBeNull();
  });
  it('resistenza per LED', () => {
    const r = ledResistor(12, 2, 0.02, 3);
    expect(r.ok && r.led).toMatchObject({ exact: 300, standard: 300, rating: 0.25 });
    const r2 = ledResistor(5, 2.1, 0.02, 1);
    expect(r2.ok && [r2.led.exact, r2.led.standard]).toEqual([145, 150]);
    expect(ledResistor(5, 3, 0.02, 2)).toEqual({ ok: false, error: 'voltage' });
    expect(ledResistor(5, 3, 0, 1)).toEqual({ ok: false, error: 'input' });
  });
});
