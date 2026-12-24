// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { validateState } from '../../shared/share-state';
import { allUnits, convert, formatValue, nearestPreset, parseMeasure, parseScale, pickUnit, readableLength, scaleFromMeasures, scaleLabel } from './scale-converter';
import { SHARE_SCHEMA } from './scale-converter.share';

describe('scale-converter: scala', () => {
  it('forme accettate', () => {
    expect(parseScale('1:87', 'it')).toBe(87);
    expect(parseScale(' 1 / 87 ', 'it')).toBe(87);
    expect(parseScale('87', 'it')).toBe(87);
    expect(parseScale('2:1', 'it')).toBe(0.5);
    expect(parseScale('1:25.000', 'it')).toBe(25000);
    expect(parseScale('1:25,000', 'en')).toBe(25000);
    expect(parseScale('1:76,2', 'it')).toBe(76.2);
  });
  it('forme rifiutate', () => {
    for (const bad of ['', '1:0', '0', '-5', '1:2:3', 'a:b', ':87', '1:', '1:1e12']) expect(parseScale(bad, 'it'), bad).toBeNull();
  });
  it('etichetta', () => {
    expect(scaleLabel(25000, 'it')).toBe('1:25.000');
    expect(scaleLabel(0.5, 'it')).toBe('2:1');
    expect(scaleLabel(76.2, 'en')).toBe('1:76.2');
  });
});

describe('scale-converter: conversioni', () => {
  it('cartografia: 4 cm a 1:25.000 sono 1 km', () => {
    expect(convert(4, 25000, 'length', 'toReal', 'cm', 'km')).toBeCloseTo(1, 12);
  });
  it('modellismo: 10 m a 1:87 sono circa 114,94 mm', () => {
    expect(convert(10, 87, 'length', 'toScale', 'm', 'mm')).toBeCloseTo(114.942529, 6);
  });
  it('aree col quadrato, volumi col cubo', () => {
    expect(convert(1, 100, 'area', 'toScale', 'm2', 'cm2')).toBeCloseTo(1, 12);
    expect(convert(1, 25000, 'area', 'toReal', 'cm2', 'ha')).toBeCloseTo(6.25, 12);
    expect(convert(1, 10, 'volume', 'toScale', 'm3', 'l')).toBeCloseTo(1, 12);
    expect(convert(1, 0.5, 'volume', 'toScale', 'cm3', 'cm3')).toBeCloseTo(8, 12);
  });
  it('unità imperiali dai valori di definizione', () => {
    expect(convert(1, 1, 'length', 'toScale', 'ft', 'in')).toBeCloseTo(12, 12);
    expect(convert(1, 1, 'length', 'toScale', 'mi', 'yd')).toBeCloseTo(1760, 9);
    expect(convert(1, 1, 'area', 'toScale', 'acre', 'ft2')).toBeCloseTo(43560, 6);
    expect(convert(1, 1, 'volume', 'toScale', 'ft3', 'in3')).toBeCloseTo(1728, 9);
    // scala architettonica: 1/4 di pollice per piede = 1:48
    expect(convert(1, 48, 'length', 'toScale', 'ft', 'in')).toBeCloseTo(0.25, 12);
  });
  it('tutte le unità e unità leggibile', () => {
    expect(allUnits(1, 1, 'length', 'toScale', 'm').find((u) => u.unit === 'cm')?.value).toBeCloseTo(100, 10);
    expect(readableLength(870)).toEqual({ unit: 'm', value: 870 });
    expect(readableLength(0.005).unit).toBe('mm');
    expect(readableLength(2500)).toEqual({ unit: 'km', value: 2.5 });
  });
  it('unità di un\'altra grandezza sostituita con quella adatta', () => {
    expect(pickUnit('area', 'cm', 'real')).toBe('m2');
    expect(pickUnit('volume', '', 'scaled')).toBe('cm3');
    expect(pickUnit('length', 'ft', 'scaled')).toBe('ft');
  });
  it('formato con sei cifre significative', () => {
    expect(formatValue(114.942529, 'it')).toBe('114,943');
    expect(formatValue(0.000123456789, 'en')).toBe('0.000123457');
    expect(formatValue(1234567.891, 'it')).toBe('1.234.567,89');
    expect(formatValue(0, 'it')).toBe('0');
    expect(parseMeasure('-1', 'it')).toBeNull();
  });
});

describe('scale-converter: da due misure', () => {
  it('ricava la scala e la scala comune più vicina', () => {
    expect(scaleFromMeasures(8.7, 'm', 10, 'cm')).toBe(87);
    expect(nearestPreset(87).deviation).toBe(0);
    const near = nearestPreset(85);
    expect(near.preset.n).toBe(87);
    expect(near.deviation).toBeCloseTo(-2.2989, 3);
    expect(scaleFromMeasures(0, 'm', 1, 'cm')).toBeNull();
    expect(scaleFromMeasures(1, 'm', 0, 'cm')).toBeNull();
  });
  it('schema del link', () => {
    const s = { mode: 'convert', dimension: 'area', direction: 'toReal', scaleText: '1:100', valueText: '5', fromUnit: 'cm2', toUnit: 'm2', realText: '', realUnit: 'm', modelText: '', modelUnit: 'cm' };
    expect(validateState(SHARE_SCHEMA, s)).toEqual(s);
    expect(validateState(SHARE_SCHEMA, { dimension: 'mass', realUnit: 'kg' })).toBeNull();
  });
});
