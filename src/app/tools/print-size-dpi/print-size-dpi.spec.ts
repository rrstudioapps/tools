// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  PRINT_FORMATS, acuityDistanceCm, comfortDistanceCm, fitFormat, mmToPx, pxToMm, quality, simpleRatio, validDpi, validPixels, validSizeMm,
} from './print-size-dpi';

describe('print-size-dpi', () => {
  it('converte i formati noti a 300 dpi', () => {
    expect([mmToPx(210, 300), mmToPx(297, 300)]).toEqual([2480, 3508]);
    expect([mmToPx(100, 300), mmToPx(150, 300)]).toEqual([1181, 1772]);
    expect([mmToPx(215.9, 300), mmToPx(279.4, 300)]).toEqual([2550, 3300]);
  });

  it('da pixel a millimetri e ritorno', () => {
    expect(pxToMm(300, 300)).toBeCloseTo(25.4, 10);
    expect(pxToMm(1920, 96)).toBeCloseTo(508, 10);
    expect(mmToPx(pxToMm(4000, 240), 240)).toBe(4000);
  });

  it('giudica la risoluzione, con la tolleranza degli arrotondamenti', () => {
    expect(quality(299.97)).toBe('excellent');
    expect(quality(299)).toBe('good');
    expect(quality(150)).toBe('fair');
    expect(quality(96)).toBe('low');
  });

  it('calcola le distanze di visione', () => {
    // un primo d'arco a 300 dpi: circa 29 cm
    expect(acuityDistanceCm(300)).toBeCloseTo(29.1, 1);
    expect(acuityDistanceCm(150)).toBeCloseTo(58.2, 1);
    expect(comfortDistanceCm(300, 400)).toBe(75);
  });

  it('riempie un formato ruotandolo come l\'immagine', () => {
    const a = fitFormat(6000, 4000, 200, 300);
    expect(a.dpi).toBeCloseTo(508, 6);
    expect(a.crop).toBeCloseTo(0, 10);
    expect(fitFormat(4000, 6000, 200, 300)).toEqual(a);
    // 4:3 su carta 3:2: si perde un nono dell'immagine
    expect(fitFormat(4000, 3000, 100, 150).crop).toBeCloseTo(1 / 9, 10);
    expect(PRINT_FORMATS.every((f) => f.w < f.h)).toBe(true);
  });

  it('riduce le proporzioni solo se leggibili', () => {
    expect(simpleRatio(6000, 4000)).toBe('3:2');
    expect(simpleRatio(1920, 1080)).toBe('16:9');
    expect(simpleRatio(2480, 3508)).toBeNull();
  });

  it('rifiuta i valori fuori limite', () => {
    expect([validPixels(0), validPixels(1.5), validPixels(null), validPixels(2_000_000), validPixels(1)]).toEqual([false, false, false, false, true]);
    expect([validDpi(0), validDpi(20_000), validDpi(300)]).toEqual([false, false, true]);
    expect([validSizeMm(-1), validSizeMm(0), validSizeMm(10)]).toEqual([false, false, true]);
  });
});
