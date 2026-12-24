// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  breakEven, computePricing, formatBp, formatMoney, grossFromNet, maxDiscount, netFromGross, parseBp, parseMoney, scenarios,
} from './margin-markup-calculator';

describe('parseMoney / parseBp / format', () => {
  it('legge gli importi in entrambe le convenzioni', () => {
    expect(parseMoney('1.234,56')).toBe(123456);
    expect(parseMoney('0.500')).toBe(50);
    expect(parseMoney('12.5')).toBe(1250);
    expect(parseMoney('€ 60')).toBe(6000);
    expect(parseMoney('0,005')).toBe(1);
  });
  it('rifiuta importi non validi o troppo grandi', () => {
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('-5')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('1,2,3')).toBeNull();
    expect(parseMoney('999999999999')).toBeNull();
  });
  it('legge le percentuali in punti base', () => {
    expect(parseBp('25')).toBe(2500);
    expect(parseBp('12,5%')).toBe(1250);
    expect(parseBp('0,125')).toBe(13);
    expect(parseBp('-1')).toBeNull();
    expect(parseBp('1001')).toBeNull();
  });
  it('formatta importi e percentuali', () => {
    expect(formatMoney(123456)).toBe('1.234,56');
    expect(formatMoney(123456, 'en-GB')).toBe('1,234.56');
    expect(formatMoney(-5)).toBe('-0,05');
    expect(formatBp(6667)).toBe('66,67%');
    expect(formatBp(4000)).toBe('40%');
    expect(formatBp(1250, 'en-GB')).toBe('12.5%');
  });
});

describe('computePricing', () => {
  it('costo 60 e prezzo 100: margine 40%, ricarico 66,67%', () => {
    const r = computePricing('cost-price', 6000, 10000);
    expect(r.ok && r.value).toMatchObject({ profit: 4000, marginBp: 4000, markupBp: 6667 });
  });
  it('costo e margine: prezzo = costo / (1 - margine)', () => {
    const r = computePricing('cost-margin', 6000, 4000);
    expect(r.ok && r.value.price).toBe(10000);
    const r2 = computePricing('cost-margin', 1000, 3333);
    expect(r2.ok && r2.value.price).toBe(1500);
  });
  it('costo e ricarico', () => {
    const r = computePricing('cost-markup', 6000, 5000);
    expect(r.ok && r.value).toMatchObject({ price: 9000, marginBp: 3333, markupBp: 5000 });
  });
  it('prezzo e margine: ricava il costo', () => {
    const r = computePricing('price-margin', 10000, 2500);
    expect(r.ok && r.value).toMatchObject({ cost: 7500, markupBp: 3333 });
  });
  it('prezzo e ricarico: ricava il costo', () => {
    const r = computePricing('price-markup', 15000, 5000);
    expect(r.ok && r.value).toMatchObject({ cost: 10000, marginBp: 3333 });
  });
  it('vendita in perdita: margine e ricarico negativi', () => {
    const r = computePricing('cost-price', 10000, 8000);
    expect(r.ok && r.value).toMatchObject({ profit: -2000, marginBp: -2500, markupBp: -2000 });
  });
  it('prezzo zero: errore (divisione per zero)', () => {
    expect(computePricing('cost-price', 500, 0)).toEqual({ ok: false, error: 'price-zero' });
  });
  it('costo zero: ricarico non definito', () => {
    const r = computePricing('cost-price', 0, 1000);
    expect(r.ok && r.value).toMatchObject({ marginBp: 10000, markupBp: null });
  });
  it('margine 100% o più dal costo: errore; dal prezzo, 100% vale costo zero', () => {
    expect(computePricing('cost-margin', 1000, 10000)).toEqual({ ok: false, error: 'margin-100' });
    const r = computePricing('price-margin', 1000, 10000);
    expect(r.ok && r.value.cost).toBe(0);
    expect(computePricing('price-margin', 1000, 10001)).toEqual({ ok: false, error: 'margin-100' });
  });
  it('importi enormi: errore, mai numeri imprecisi', () => {
    expect(computePricing('cost-markup', 100_000_000_00, 100_000).ok).toBe(false);
    expect(computePricing('cost-price', NaN, 100).ok).toBe(false);
  });
});

describe('IVA', () => {
  it('prezzo ivato e scorporo', () => {
    expect(grossFromNet(10000, 2200)).toBe(12200);
    expect(netFromGross(12200, 2200)).toBe(10000);
    expect(netFromGross(999, 2200)).toBe(819);
  });
});

describe('scenari, sconto massimo, pareggio', () => {
  it('tabella con margini 10-60%', () => {
    const s = scenarios(6000);
    expect(s).toHaveLength(6);
    expect(s[3]).toMatchObject({ marginBp: 4000, price: 10000, profit: 4000, markupBp: 6667 });
    expect(s[0].price).toBe(6667);
  });
  it('scenari con costo zero', () => {
    expect(scenarios(0)[0]).toMatchObject({ price: 0, markupBp: null });
  });
  it('sconto massimo: prezzo 100, costo 60, margine obiettivo 20%', () => {
    const d = maxDiscount(6000, 10000, 2000);
    expect(d).toMatchObject({ minPrice: 7500, discount: 2500, discountBp: 2500, none: false });
  });
  it('sconto massimo arrotonda per eccesso il prezzo minimo', () => {
    const d = maxDiscount(1000, 2000, 3333);
    expect(d?.minPrice).toBe(1500); // 1000 / 0,6667 = 1499,93 → 1500
  });
  it('margine già sotto l\'obiettivo: nessuno sconto', () => {
    expect(maxDiscount(9000, 10000, 2000)).toMatchObject({ none: true, discount: 0 });
  });
  it('sconto massimo: obiettivo 100% o prezzo zero → null', () => {
    expect(maxDiscount(100, 200, 10000)).toBeNull();
    expect(maxDiscount(100, 0, 1000)).toBeNull();
  });
  it('pareggio: 5000 € di costi fissi, 40 € per unità', () => {
    expect(breakEven(500000, 6000, 10000)).toEqual({ units: 125, revenue: 1250000, perUnit: 4000 });
    expect(breakEven(500001, 6000, 10000)?.units).toBe(126);
  });
  it('pareggio impossibile se prezzo ≤ costo; costi fissi zero = 0 unità', () => {
    expect(breakEven(1000, 6000, 6000)).toBeNull();
    expect(breakEven(1000, 6000, 5000)).toBeNull();
    expect(breakEven(0, 6000, 10000)?.units).toBe(0);
  });
});
