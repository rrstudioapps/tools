// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { SIZES, findSize, mmToIn, mmToPx, scaleBoxes, sheetGrams, validGsm, validSheets } from './paper-sizes';

const dims = (id: string): [number, number] => {
  const s = findSize(id)!;
  return [s.w, s.h];
};

describe('paper-sizes', () => {
  it('riporta le misure delle serie ISO 216 e 269', () => {
    expect(dims('a0')).toEqual([841, 1189]);
    expect(dims('a4')).toEqual([210, 297]);
    expect(dims('b5')).toEqual([176, 250]);
    expect(dims('c4')).toEqual([229, 324]);
    expect(dims('a10')).toEqual([26, 37]);
  });

  it('ogni misura ISO è la metà della precedente, arrotondata per difetto', () => {
    for (const g of ['a', 'b', 'c']) {
      for (let n = 1; n <= 10; n++) {
        const [pw, ph] = dims(`${g}${n - 1}`);
        expect(dims(`${g}${n}`)).toEqual([Math.floor(ph / 2), pw]);
      }
    }
  });

  it('A0 misura circa un metro quadrato', () => {
    expect(sheetGrams(...dims('a0'), 1)).toBeCloseTo(1, 3);
  });

  it('i formati americani sono definiti in pollici', () => {
    expect(dims('letter')).toEqual([215.9, 279.4]);
    expect(dims('legal')).toEqual([215.9, 355.6]);
    expect(mmToIn(dims('tabloid')[1])).toBeCloseTo(17, 10);
  });

  it('converte in pixel', () => {
    expect([mmToPx(210, 300), mmToPx(297, 300)]).toEqual([2480, 3508]);
    expect([mmToPx(215.9, 72), mmToPx(279.4, 72)]).toEqual([612, 792]);
  });

  it('pesa un foglio dalla grammatura', () => {
    expect(sheetGrams(210, 297, 80)).toBeCloseTo(4.9896, 6);
    expect(sheetGrams(210, 297, 80) * 500).toBeCloseTo(2494.8, 6);
  });

  it('ha id unici e lati in ordine corto × lungo', () => {
    expect(new Set(SIZES.map((s) => s.id)).size).toBe(SIZES.length);
    expect(SIZES.every((s) => s.w < s.h)).toBe(true);
  });

  it('scala i rettangoli con lo stesso rapporto', () => {
    expect(scaleBoxes([{ w: 200, h: 100 }, { w: 100, h: 50 }], 100, 100)).toEqual([{ w: 100, h: 50 }, { w: 50, h: 25 }]);
  });

  it('rifiuta grammature e quantità non valide', () => {
    expect([validGsm(0), validGsm(null), validGsm(80)]).toEqual([false, false, true]);
    expect([validSheets(0), validSheets(2.5), validSheets(3)]).toEqual([false, false, true]);
  });
});
