// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { INGREDIENTS, convertAll, formatQty, oven, panArea, readQty, scaleRecipe, unitMl } from './cooking-converter';

describe('conversione', () => {
  it('usa le definizioni esatte di unità (NIST)', () => {
    expect(unitMl('cup', 'us')).toBeCloseTo(236.5882365, 6);
    expect(unitMl('cup', 'metric')).toBe(250);
    expect((unitMl('tbsp', 'us')! * 16)).toBeCloseTo(unitMl('cup', 'us')!, 6);
    expect(convertAll(1, 'lb', 1, 'us').g).toBeCloseTo(453.59237, 8);
    expect(convertAll(1, 'lb', 1, 'us').oz).toBeCloseTo(16, 8);
  });
  it('passa da volume a peso con la densità', () => {
    expect(convertAll(1, 'cup', INGREDIENTS.flour, 'us').g).toBeCloseTo(125.39, 1);
    expect(convertAll(1, 'cup', INGREDIENTS.sugar, 'us').g).toBeCloseTo(201.1, 1);
    expect(convertAll(92, 'g', INGREDIENTS.oliveoil, 'metric').ml).toBeCloseTo(100, 8);
  });
  it('il giro peso → volume → peso torna al valore di partenza', () => {
    const ml = convertAll(250, 'g', 0.53, 'us').ml;
    expect(convertAll(ml, 'ml', 0.53, 'us').g).toBeCloseTo(250, 8);
  });
  it('formatta con la lingua', () => {
    expect(formatQty(125.39, 'it')).toBe('125');
    expect(formatQty(12.54, 'it')).toBe('12,5');
    expect(formatQty(0.528, 'en')).toBe('0.53');
  });
});

describe('forno', () => {
  it('converte fra Celsius, Fahrenheit, gas e ventilato', () => {
    expect(oven(180, 'c')).toEqual({ c: 180, fan: 160, f: 356, gas: '4' });
    expect(oven(212, 'f')!.c).toBe(100);
    expect(oven(160, 'fan')!.c).toBe(180);
    expect(oven(7, 'gas')).toEqual({ c: 200, fan: 180, f: 392, gas: '6' });
  });
  it('fuori scala', () => {
    expect(oven(80, 'c')!.gas).toBeNull();
    expect(oven(400, 'c')).toBeNull();
    expect(oven(-1, 'c')).toBeNull();
    expect(oven(11, 'gas')).toBeNull();
    expect(oven(NaN, 'c')).toBeNull();
  });
});

describe('ricetta', () => {
  it('legge frazioni, numeri misti e decimali', () => {
    expect(readQty('1 1/2', 'it')).toBe(1.5);
    expect(readQty('1½', 'it')).toBe(1.5);
    expect(readQty('¾', 'en')).toBe(0.75);
    expect(readQty('1.000', 'it')).toBe(1000);
    expect(readQty('0.500', 'it')).toBe(0.5);
    expect(readQty('2,5', 'it')).toBe(2.5);
    expect(readQty('1/0', 'it')).toBeNull();
  });
  it('raddoppia le quantità in testa e quelle con unità', () => {
    const r = scaleRecipe('3 uova\n- 1/2 tazza di latte\nFarina 200 g\n2-3 mele', 2, 'it');
    expect(r.text).toBe('6 uova\n- 1 tazza di latte\nFarina 400 g\n4-6 mele');
    expect(r.count).toBe(4);
  });
  it('lascia tempi, temperature, misure e numerazione', () => {
    const text = '24x24 teglia\n1. Scalda il forno a 180 °C\n30 minuti di riposo\n24 cm di teglia\n2) Cuoci per 20 minuti';
    expect(scaleRecipe(text, 3, 'it')).toEqual({ text, count: 0 });
  });
  it('scala dentro un passaggio numerato e tiene le frazioni', () => {
    expect(scaleRecipe('1. Unisci 100 g di burro', 1.5, 'it').text).toBe('1. Unisci 150 g di burro');
    expect(scaleRecipe('1/2 cucchiaino di sale', 0.5, 'it').text).toBe('1/4 cucchiaino di sale');
    expect(scaleRecipe('1½ cups milk', 2, 'en').text).toBe('3 cups milk');
    expect(scaleRecipe('Uova: 3\nPersone: 4\nTempo di cottura: 30', 2, 'it')).toEqual({ text: 'Uova: 6\nPersone: 4\nTempo di cottura: 30', count: 1 });
  });
  it('non scambia una parola che comincia come un\'unità', () => {
    expect(scaleRecipe('Aggiungi 2 limoni', 2, 'it').count).toBe(0);
  });
});

describe('teglie', () => {
  it('calcola le aree', () => {
    expect(panArea({ shape: 'round', a: 24, b: 0 })).toBeCloseTo(452.39, 2);
    expect(panArea({ shape: 'square', a: 20, b: 0 })).toBe(400);
    expect(panArea({ shape: 'rect', a: 30, b: 20 })).toBe(600);
  });
  it('rifiuta misure non valide', () => {
    expect(panArea({ shape: 'round', a: 0, b: 0 })).toBeNull();
    expect(panArea({ shape: 'rect', a: 30, b: NaN })).toBeNull();
    expect(panArea({ shape: 'square', a: 500, b: 0 })).toBeNull();
  });
});
