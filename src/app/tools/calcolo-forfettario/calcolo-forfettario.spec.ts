// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ATECO_GROUPS, computeForfettario, formatCents, parseBp, parseCents, type ForfInput } from './calcolo-forfettario';

const base: ForfInput = {
  turnoverCents: 5_000_000,
  coeffBp: 7800,
  taxBp: 1500,
  inpsKind: 'separata',
  inpsBp: 2607,
  reduction: false,
};

function ok(p: Partial<ForfInput> = {}) {
  const r = computeForfettario({ ...base, ...p });
  if (!r.ok) throw new Error('atteso ok: ' + r.error);
  return r.value;
}

describe('computeForfettario', () => {
  it('professionista, gestione separata, aliquota 15 %', () => {
    const v = ok();
    expect(v.incomeCents).toBe(3_900_000);
    expect(v.inpsCents).toBe(1_016_730);
    expect(v.taxableCents).toBe(2_883_270);
    expect(v.taxCents).toBe(432_491); // 4.324,905 arrotondato
    expect(v.netCents).toBe(5_000_000 - 1_016_730 - 432_491);
    expect(v.per100Cents).toBe(7102);
    expect(v.overThreshold).toBe(false);
  });

  it('aliquota 5 % e artigiani/commercianti senza riduzione', () => {
    const v = ok({ taxBp: 500, coeffBp: 4000, inpsKind: 'artcomm', inpsBp: 2400 });
    expect(v.incomeCents).toBe(2_000_000);
    expect(v.inpsCents).toBe(480_000);
    expect(v.taxableCents).toBe(1_520_000);
    expect(v.taxCents).toBe(76_000);
    expect(v.netCents).toBe(5_000_000 - 480_000 - 76_000);
  });

  it('riduzione 35 % solo per artigiani e commercianti', () => {
    const art = ok({ coeffBp: 4000, inpsKind: 'artcomm', inpsBp: 2400, reduction: true });
    expect(art.inpsCents).toBe(312_000); // 4.800 × 65 %
    const sep = ok({ reduction: true });
    expect(sep.inpsCents).toBe(1_016_730); // ignorata con la gestione separata
  });

  it('soglie di 85.000 € e 100.000 €', () => {
    expect(ok({ turnoverCents: 8_500_000 }).overThreshold).toBe(false);
    expect(ok({ turnoverCents: 8_500_001 }).overThreshold).toBe(true);
    expect(ok({ turnoverCents: 9_900_000 }).overHardThreshold).toBe(false);
    expect(ok({ turnoverCents: 10_000_001 }).overHardThreshold).toBe(true);
  });

  it('aliquote a zero: niente contributi né imposta', () => {
    const v = ok({ taxBp: 0, inpsBp: 0 });
    expect(v.netCents).toBe(5_000_000);
    expect(v.per100Cents).toBe(10_000);
  });

  it('contributi oltre il reddito: imponibile mai negativo', () => {
    const v = ok({ coeffBp: 100, inpsBp: 10_000 });
    expect(v.incomeCents).toBe(50_000);
    expect(v.taxableCents).toBe(0);
    expect(v.taxCents).toBe(0);
  });

  it('errori sui campi', () => {
    const err = (p: Partial<ForfInput>) => {
      const r = computeForfettario({ ...base, ...p });
      return r.ok ? null : r.error;
    };
    expect(err({ turnoverCents: 0 })).toBe('turnover');
    expect(err({ turnoverCents: 10.5 })).toBe('turnover');
    expect(err({ coeffBp: 0 })).toBe('coeff');
    expect(err({ coeffBp: 10_001 })).toBe('coeff');
    expect(err({ taxBp: -1 })).toBe('tax');
    expect(err({ inpsBp: 10_001 })).toBe('inps');
  });

  it('i gruppi hanno i coefficienti 40/54/62/67/78/86', () => {
    const set = new Set(ATECO_GROUPS.map((g) => g.coeffBp));
    expect([...set].sort((a, b) => a - b)).toEqual([4000, 5400, 6200, 6700, 7800, 8600]);
  });
});

describe('parse e formato', () => {
  it('parseCents e parseBp', () => {
    expect(parseCents('50.000', 'it')).toBe(5_000_000);
    expect(parseCents('50000,5', 'it')).toBe(5_000_050);
    expect(parseCents('-1', 'it')).toBeNull();
    expect(parseCents('x', 'it')).toBeNull();
    expect(parseBp('26,07', 'it')).toBe(2607);
    expect(parseBp('26.07', 'en')).toBe(2607);
    expect(parseBp('101', 'it')).toBeNull();
    expect(parseBp('', 'it')).toBeNull();
  });
  it('formatCents', () => {
    expect(formatCents(3_550_779, 'it')).toBe('35.507,79');
    expect(formatCents(3_550_779, 'en')).toBe('35,507.79');
    expect(formatCents(0, 'it')).toBe('0,00');
  });
});
