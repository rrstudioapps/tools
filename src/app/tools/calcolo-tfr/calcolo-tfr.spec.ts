// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { IVS_BP, computeTfr, dayNumber, formatCents, parseBp, parseCents, type TfrInput } from './calcolo-tfr';

const base: TfrInput = {
  ralCents: 2_700_000,
  hire: '2020-01-01',
  end: '2022-12-31',
  inflBp: 0,
  advanceCents: 0,
  subBp: 1700,
  sepBp: 2300,
  // i casi qui sotto isolano quota e rivalutazione; lo 0,50% ha un test a parte
  ivsBp: 0,
};

describe('computeTfr', () => {
  it('tre anni interi: quota, rivalutazione 1,5 % e imposta sostitutiva', () => {
    const r = computeTfr(base);
    if (!r.ok) throw new Error('atteso ok');
    const v = r.value;
    expect(v.quotaAnnualCents).toBe(200_000);
    expect(v.quotaCents).toBe(600_000);
    expect(v.revalCents).toBe(9037);
    expect(v.years.map((y) => y.revalCents)).toEqual([0, 3000, 6037]);
    expect(v.subTaxCents).toBe(510 + 1026);
    expect(v.grossCents).toBe(600_000 + 9037);
    expect(v.afterAdvanceCents).toBe(600_000 + 9037 - 1536);
    expect(v.sepTaxCents).toBe(138_000);
    expect(v.netCents).toBe(v.afterAdvanceCents - 138_000);
    expect(v.days).toBe(366 + 365 + 365);
  });

  it('inflazione 2 %: coefficiente 1,5 % + 75 % di 2 % = 3 %', () => {
    const r = computeTfr({ ...base, inflBp: 200, end: '2021-12-31', subBp: 0 });
    if (!r.ok) throw new Error('atteso ok');
    expect(r.value.revalCents).toBe(6000); // 2000,00 × 3 %
    expect(r.value.subTaxCents).toBe(0);
  });

  it('anticipo detratto da netto e base della tassazione separata', () => {
    const r = computeTfr({ ...base, advanceCents: 100_000 });
    if (!r.ok) throw new Error('atteso ok');
    expect(r.value.advanceCents).toBe(100_000);
    expect(r.value.sepBaseCents).toBe(500_000);
    expect(r.value.sepTaxCents).toBe(115_000);
    expect(r.value.afterAdvanceCents).toBe(600_000 + 9037 - 1536 - 100_000);
  });

  it('un solo giorno di servizio: rateo di 1/366 o 1/365', () => {
    const r = computeTfr({ ...base, hire: '2020-03-01', end: '2020-03-01' });
    if (!r.ok) throw new Error('atteso ok');
    expect(r.value.days).toBe(1);
    expect(r.value.quotaCents).toBe(Math.round(200_000 / 366));
    expect(r.value.revalCents).toBe(0);
  });

  it('cessazione a metà anno: rivalutazione proporzionale ai giorni', () => {
    const r = computeTfr({ ...base, end: '2021-06-30', subBp: 0 });
    if (!r.ok) throw new Error('atteso ok');
    // fondo a fine 2020 = 2000,00; 181 giorni su 365 al 1,5 %
    expect(r.value.years[1].revalCents).toBe(Math.round(200_000 * 0.015 * (181 / 365)));
    expect(r.value.years[1].days).toBe(181);
  });

  it('errori: retribuzione, date, ordine, durata, inflazione, anticipo', () => {
    const err = (p: Partial<TfrInput>) => {
      const r = computeTfr({ ...base, ...p });
      return r.ok ? null : r.error;
    };
    expect(err({ ralCents: 0 })).toBe('ral');
    expect(err({ hire: '' })).toBe('hire');
    expect(err({ hire: '2021-02-30' })).toBe('hire');
    expect(err({ end: 'abc' })).toBe('end');
    expect(err({ hire: '2023-01-01' })).toBe('order');
    expect(err({ hire: '1950-01-01', end: '2022-01-01' })).toBe('span');
    expect(err({ inflBp: -1 })).toBe('infl');
    expect(err({ inflBp: 6000 })).toBe('infl');
    expect(err({ subBp: 20_000 })).toBe('sub');
    expect(err({ sepBp: -5 })).toBe('sep');
    expect(err({ advanceCents: 10_000_000 })).toBe('advance');
  });

  it('con lo 0,50% la quota annua è retribuzione ÷ 13,5 meno lo 0,50%', () => {
    // 25.000 € ÷ 13,5 = 1.851,85 €; meno 125,00 € = 1.726,85 €
    const r = computeTfr({ ...base, ralCents: 2_500_000, hire: '2025-01-01', end: '2025-12-31', ivsBp: IVS_BP });
    if (!r.ok) throw new Error('atteso ok');
    expect(r.value.quotaAnnualCents).toBe(172_685);
    expect(r.value.quotaCents).toBe(172_685);
  });

  it('retribuzione dispari: la quota annua è arrotondata al centesimo', () => {
    const r = computeTfr({ ...base, ralCents: 3_000_001, end: '2020-12-31' });
    if (!r.ok) throw new Error('atteso ok');
    expect(r.value.quotaAnnualCents).toBe(Math.round((3_000_001 * 2) / 27));
  });
});

describe('parse e formato', () => {
  it('parseCents accetta virgola e punto, rifiuta negativi e testo', () => {
    expect(parseCents('27.000,50', 'it')).toBe(2_700_050);
    expect(parseCents('1234.56', 'en')).toBe(123_456);
    expect(parseCents('-5', 'it')).toBeNull();
    expect(parseCents('abc', 'it')).toBeNull();
    expect(parseCents('', 'it')).toBeNull();
    expect(parseCents('999999999999', 'it')).toBeNull();
  });
  it('parseBp: 1,5 diventa 150 e il massimo è rispettato', () => {
    expect(parseBp('1,5', 'it')).toBe(150);
    expect(parseBp('17 %', 'it')).toBe(1700);
    expect(parseBp('120', 'it')).toBeNull();
    expect(parseBp('60', 'it', 50)).toBeNull();
  });
  it('dayNumber valida le date reali', () => {
    expect(dayNumber('2024-02-29')).not.toBeNull();
    expect(dayNumber('2023-02-29')).toBeNull();
    expect(dayNumber('2023-13-01')).toBeNull();
    expect(dayNumber('1-1-2023')).toBeNull();
  });
  it('formatCents raggruppa le migliaia', () => {
    expect(formatCents(123_456_789, 'it')).toBe('1.234.567,89');
    expect(formatCents(123_456_789, 'en')).toBe('1,234,567.89');
    expect(formatCents(5, 'it')).toBe('0,05');
    expect(formatCents(-100_000, 'it')).toBe('-1.000,00');
  });
});
