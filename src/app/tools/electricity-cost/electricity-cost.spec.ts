// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';
import { costCents, decodeDevice, emptyDevice, encodeDevice, evaluate, formatCents, kwh, parsePrice, type Device } from './electricity-cost';

const parse = (s: string) => parseDecimal(s, 'it');
const dev = (patch: Partial<Device>): Device => ({ ...emptyDevice(), ...patch });
const usage = (patch: Partial<Device>) => {
  const r = evaluate(dev(patch), parse);
  if (r.kind !== 'ok') throw new Error('attesa una riga valida: ' + JSON.stringify(r));
  return r;
};

describe('electricity-cost', () => {
  it('100 W per 10 ore al giorno sono 1 kWh al giorno e 365 all\'anno', () => {
    const u = usage({ watts: '100', hours: '10' });
    expect(kwh(u.active, 'day')).toBe(1);
    expect(kwh(u.active, 'year')).toBe(365);
    expect(u.idle).toBe(0);
  });

  it('calcola i costi in centesimi interi', () => {
    const u = usage({ watts: '100', hours: '10' });
    const price = parsePrice('0,25', parse)!;
    expect(price).toBe(250_000);
    expect(costCents(u.active, price, 'day')).toBe(25);
    expect(costCents(u.active, price, 'year')).toBe(9125);
    // 91,25 / 12 = 7,604…
    expect(costCents(u.active, price, 'month')).toBe(760);
  });

  it('arrotonda il mezzo centesimo per eccesso', () => {
    // 1 kWh al giorno a 0,005 €/kWh
    const u = usage({ watts: '100', hours: '10' });
    expect(costCents(u.active, 5000, 'day')).toBe(1);
    expect(costCents(u.active, 4999, 'day')).toBe(0);
  });

  it('conta lo standby nelle ore in cui l\'apparecchio non è in uso', () => {
    // 1 W sempre in standby per 24 ore = 8,76 kWh all'anno
    const off = usage({ watts: '0', hours: '0', standby: '1' });
    expect(kwh(off.idle, 'year')).toBeCloseTo(8.76, 10);
    const tv = usage({ watts: '100', hours: '4', standby: '0,5' });
    expect(kwh(tv.idle, 'day')).toBeCloseTo(0.01, 10);
  });

  it('tiene conto dei giorni alla settimana e della quantità', () => {
    const u = usage({ watts: '1000', hours: '1', days: '1', quantity: '3' });
    // 3 kWh a settimana
    expect(kwh(u.active, 'year')).toBeCloseTo((3 * 365) / 7, 10);
  });

  it('accetta virgola e punto nelle ore', () => {
    expect(usage({ watts: '60', hours: '1,5' }).active).toBe(usage({ watts: '60', hours: '1.5' }).active);
  });

  it('riconosce le righe vuote', () => {
    expect(evaluate(emptyDevice(), parse)).toEqual({ kind: 'empty' });
  });

  it.each<[Partial<Device>, string]>([
    [{ hours: '2' }, 'watts'],
    [{ watts: '-5', hours: '2' }, 'watts'],
    [{ watts: '100001', hours: '2' }, 'watts'],
    [{ watts: '100' }, 'hours'],
    [{ watts: '100', hours: '25' }, 'hours'],
    [{ watts: '100', hours: '2', days: '0' }, 'days'],
    [{ watts: '100', hours: '2', days: '8' }, 'days'],
    [{ watts: '100', hours: '2', standby: 'x' }, 'standby'],
    [{ watts: '100', hours: '2', quantity: '0' }, 'quantity'],
    [{ watts: '100', hours: '2', quantity: '1,5' }, 'quantity'],
  ])('segnala il campo sbagliato %o', (patch, field) => {
    expect(evaluate(dev(patch), parse)).toEqual({ kind: 'error', field });
  });

  it('rifiuta prezzi vuoti o non validi', () => {
    expect(parsePrice('', parse)).toBeNull();
    expect(parsePrice('-1', parse)).toBeNull();
    expect(parsePrice('101', parse)).toBeNull();
    expect(parsePrice('€ 0,2', parse)).toBe(200_000);
  });

  it('regge il caso più grande senza perdere precisione', () => {
    const u = usage({ watts: '100000', hours: '24', quantity: '999' });
    // 99 900 kW × 8760 h × 100 €/kWh
    expect(costCents(u.active, 100_000_000, 'year')).toBe(99_900 * 8760 * 100 * 100);
  });

  it('formatta i centesimi', () => {
    expect(formatCents(123450, 'it')).toBe('1.234,50');
    expect(formatCents(5, 'en')).toBe('0.05');
  });

  it('codifica e decodifica una riga per il link', () => {
    const d = dev({ name: 'Frigo', watts: '40', hours: '24' });
    expect(decodeDevice(encodeDevice(d))).toEqual(d);
    expect(decodeDevice('{')).toBeNull();
    expect(decodeDevice('[1,2]')).toBeNull();
    expect(decodeDevice(JSON.stringify(['a'.repeat(61), '', '', '', '', '']))).toBeNull();
  });
});
