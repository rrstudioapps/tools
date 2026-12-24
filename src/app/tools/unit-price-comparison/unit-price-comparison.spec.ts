// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';
import { type Offer, decodeOffer, emptyOffer, encodeOffer, evaluate, formatCents, formatUnitPrice, rank, unitPrice } from './unit-price-comparison';

const parse = (s: string) => parseDecimal(s, 'it');
const offer = (o: Partial<Offer>): Offer => ({ ...emptyOffer(), ...o });
const run = (o: Partial<Offer>) => evaluate(offer(o), parse);
const ok = (o: Partial<Offer>) => {
  const r = run(o);
  if (r.kind !== 'ok') throw new Error(JSON.stringify(r));
  return r;
};

describe('evaluate', () => {
  it('prezzo al kg, al litro e al pezzo', () => {
    expect(unitPrice(ok({ price: '1,29', quantity: '500' }))).toBeCloseTo(2.58, 10);
    expect(unitPrice(ok({ price: '2,40', quantity: '1,5', unit: 'l', packs: '6' }))).toBeCloseTo(2.4 / 9, 10);
    expect(unitPrice(ok({ price: '3', quantity: '12', unit: 'pz' }))).toBeCloseTo(0.25, 10);
    expect(unitPrice(ok({ price: '1', quantity: '2', unit: 'hg' }))).toBeCloseTo(5, 10);
    expect(unitPrice(ok({ price: '1', quantity: '75', unit: 'cl' }))).toBeCloseTo(4 / 3, 10);
  });
  it('3x2, sconto e seconda confezione', () => {
    expect(ok({ price: '2', quantity: '100', offer: 'nxm', a: '3', b: '2' })).toMatchObject({ cents: 400, items: 3, milli: 300_000 });
    expect(ok({ price: '1,99', quantity: '100', offer: 'percent', a: '30' })).toMatchObject({ cents: 139, items: 1 });
    expect(ok({ price: '1,99', quantity: '100', offer: 'second', a: '50' })).toMatchObject({ cents: 299, items: 2 });
    expect(ok({ price: '2', quantity: '100', offer: 'second', a: '100' })).toMatchObject({ cents: 200, items: 2 });
  });
  it('righe vuote ed errori', () => {
    expect(run({}).kind).toBe('empty');
    const field = (o: Partial<Offer>) => {
      const r = run({ price: '1', quantity: '1', ...o });
      return r.kind === 'error' ? r.field : r.kind;
    };
    expect(field({ price: '0' })).toBe('price');
    expect(field({ price: '1,999' })).toBe('price');
    expect(field({ price: '' })).toBe('price');
    expect(field({ quantity: '-1' })).toBe('quantity');
    expect(field({ packs: '0' })).toBe('packs');
    expect(field({ offer: 'nxm', a: '1', b: '1' })).toBe('a');
    expect(field({ offer: 'nxm', a: '3', b: '3' })).toBe('b');
    expect(field({ offer: 'percent', a: '100' })).toBe('a');
    expect(field({ offer: 'percent', a: '' })).toBe('a');
    expect(field({ offer: 'second', a: '101' })).toBe('a');
  });
});

describe('rank', () => {
  it('ordina per prezzo unitario dentro ogni famiglia', () => {
    const list = [
      offer({ price: '1,50', quantity: '500' }),
      offer({ price: '2,00', quantity: '1', unit: 'kg' }),
      offer({ price: '1', quantity: '1', unit: 'l' }),
      offer({}),
    ].map((o) => evaluate(o, parse));
    const [mass, volume] = rank(list);
    expect(mass.offers.map((o) => o.index)).toEqual([1, 0]);
    expect(mass.offers[0].best).toBe(true);
    expect(mass.offers[1].extraPercent).toBeCloseTo(50, 10);
    // 500 g al prezzo della migliore costano 1,00 €
    expect(mass.offers[1].extraCents).toBe(50);
    expect(mass.maxSaving).toBeCloseTo(100 / 3, 10);
    expect(volume.family).toBe('volume');
    expect(volume.offers).toHaveLength(1);
  });
  it('a parità di prezzo unitario vincono entrambe', () => {
    const [f] = rank([offer({ price: '0,10', quantity: '100' }), offer({ price: '0,30', quantity: '300' })].map((o) => evaluate(o, parse)));
    expect(f.offers.map((o) => o.best)).toEqual([true, true]);
    expect(f.maxSaving).toBeCloseTo(0, 10);
  });
  it('nessuna offerta valida', () => {
    expect(rank([{ kind: 'empty' }])).toEqual([]);
  });
});

describe('testo', () => {
  it('centesimi e prezzo unitario', () => {
    expect(formatCents(5, 'it')).toBe('0,05');
    expect(formatCents(123_450, 'it')).toBe('1.234,50');
    expect(formatCents(123_450, 'en')).toBe('1,234.50');
    expect(formatUnitPrice(2.58, 'it')).toBe('2,58');
    expect(formatUnitPrice(4 / 3, 'en')).toBe('1.333');
    expect(formatUnitPrice(0.26666, 'it')).toBe('0,2667');
  });
  it('riga del link', () => {
    const o = offer({ name: 'A | "B"', price: '1', quantity: '2', unit: 'kg', offer: 'nxm', a: '3', b: '2' });
    expect(decodeOffer(encodeOffer(o))).toEqual(o);
    for (const bad of ['x', '{}', '[1]', JSON.stringify(['', '', '', 'oz', '', 'none', '', ''])]) expect(decodeOffer(bad)).toBeNull();
  });
});
