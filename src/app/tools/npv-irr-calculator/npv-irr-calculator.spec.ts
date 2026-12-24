// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_FLOWS, analyze, irr, npv, parseDate, parseFlows, toCsv, type Flow } from './npv-irr-calculator';

const flows = (...euro: number[]): Flow[] => euro.map((e, t) => ({ t, date: null, cents: e * 100 }));
const rates = (f: Flow[]) => {
  const r = irr(f);
  return r.kind === 'ok' ? r.rates : r.kind;
};
const ok = (text: string, rate = '10', mode: 'periods' | 'dates' = 'periods', lang: 'it' | 'en' = 'en') => {
  const r = analyze(text, rate, mode, lang);
  if (!r.ok) throw new Error(r.error.code);
  return r.data;
};
// esempio di XNPV e XIRR della documentazione di Excel
const XL = '2008-01-01 -10000\n2008-03-01 2750\n2008-10-30 4250\n2009-02-15 3250\n2009-04-01 2750';

describe('esempi noti dei fogli di calcolo', () => {
  it('NPV: investimento iniziale più NPV dei flussi successivi', () => {
    expect(ok('-40000\n8000\n9200\n10000\n12000\n14500', '8').npv).toBe(192206);
  });

  it('IRR', () => {
    const [r] = rates(flows(-70000, 12000, 15000, 18000, 21000, 26000)) as number[];
    expect(r).toBeCloseTo(0.0866309480, 8);
    expect((rates(flows(-70000, 12000, 15000, 18000, 21000)) as number[])[0]).toBeCloseTo(-0.0212448482, 8);
    expect((rates(flows(-70000, 12000, 15000)) as number[])[0]).toBeCloseTo(-0.4435069413, 8);
  });

  it('XNPV e XIRR con date e giorni/365', () => {
    const a = ok(XL, '9', 'dates');
    expect(a.npv).toBe(208665);
    expect(a.irr.kind === 'ok' && a.irr.rates.length === 1 && a.irr.rates[0]).toBeCloseTo(0.373362535, 7);
  });

  it('le righe con le date vengono ordinate', () => {
    expect(ok(XL.split('\n').reverse().join('\n'), '9', 'dates').npv).toBe(208665);
  });
});

describe('TIR multipli o assenti', () => {
  it('trova tutte le soluzioni', () => {
    // -1000 + 2500x - 1540x² = 0 → r = 10% e 40%
    const r = rates(flows(-1000, 2500, -1540)) as number[];
    expect(r).toHaveLength(2);
    expect(r[0]).toBeCloseTo(0.1, 8);
    expect(r[1]).toBeCloseTo(0.4, 8);
    // tre radici: (x-1/1.1)(x-1/1.2)(x-1/1.3)
    const three = rates(flows(-1000, 3600, -4310, 1716)) as number[];
    expect(three.map((v) => Math.round(v * 1e6) / 1e6)).toEqual([0.1, 0.2, 0.3]);
  });

  it('radice doppia contata una volta', () => {
    const r = rates(flows(-100, 220, -121)) as number[];
    expect(r).toHaveLength(1);
    expect(r[0]).toBeCloseTo(0.1, 5);
  });

  it('nessuna soluzione', () => {
    expect(rates(flows(100, 200))).toBe('none');
    expect(rates(flows(-100, -200))).toBe('none');
    expect(rates(flows(100, -100, 100))).toBe('none');
    expect(rates(flows(0, 0))).toBe('none');
  });

  it('serie lunghe senza overflow, troppi cambi di segno segnalati', () => {
    const long = flows(-10000, ...Array<number>(MAX_FLOWS - 1).fill(100));
    const [r] = rates(long) as number[];
    expect(npv(r, long)).toBeCloseTo(0, 0);
    expect(rates(flows(...Array.from({ length: 60 }, (_, i) => (i % 2 ? 1 : -1))))).toBe('tooComplex');
  });
});

describe('recupero', () => {
  it('interpolato nel periodo, semplice e attualizzato', () => {
    const a = ok('-1000\n400\n400\n400', '10');
    expect(a.payback).toEqual({ t: 2.5, date: null, lost: false });
    // cumulato attualizzato dopo 2 periodi -305,79; il terzo vale 300,53: non basta
    expect(a.discountedPayback).toBe('never');
    expect(a.npv).toBe(-526);
    // con 500 l'anno: -132,23 dopo 2 periodi, il terzo vale 375,66
    const d = ok('-1000\n500\n500\n500', '10').discountedPayback;
    expect(typeof d === 'object' && d.t).toBeCloseTo(2.352, 3);
  });

  it('con le date l’importo arriva quel giorno', () => {
    const p = ok('2026-01-01 -100\n2027-01-01 150', '0', 'dates').payback;
    expect(p).toEqual({ t: 1, date: Date.UTC(2027, 0, 1), lost: false });
  });

  it('non serve, mai, o poi perso', () => {
    expect(ok('100\n100').payback).toBe('notNeeded');
    expect(ok('-100\n10').payback).toBe('never');
    expect(ok('-100\n200\n-500').payback).toMatchObject({ t: 0.5, lost: true });
  });
});

describe('lettura dei dati', () => {
  it('numeri e date nelle due lingue', () => {
    const it = parseFlows('31/01/2026; -1.000,50 €\n2026-03-01\t200', 'dates', 'it');
    expect('flows' in it && it.flows.map((f) => f.cents)).toEqual([-100050, 20000]);
    expect(parseDate('01/31/2026', 'en')).toBe(Date.UTC(2026, 0, 31));
    expect(parseDate('31/02/2026', 'it')).toBeNull();
    expect(parseDate('2026-13-01', 'it')).toBeNull();
  });

  it('indica la riga sbagliata', () => {
    expect(analyze('-100\n\nciao', '10', 'periods', 'it')).toEqual({ ok: false, error: { code: 'amount', line: 3 } });
    expect(analyze('-100', '10', 'dates', 'it')).toEqual({ ok: false, error: { code: 'line', line: 1 } });
    expect(analyze('oggi 5', '10', 'dates', 'it')).toEqual({ ok: false, error: { code: 'date', line: 1 } });
    expect(analyze('', '10', 'periods', 'it')).toEqual({ ok: false, error: { code: 'empty', line: 0 } });
    expect(analyze('1\n'.repeat(MAX_FLOWS + 1), '10', 'periods', 'it')).toEqual({ ok: false, error: { code: 'tooMany', line: 0 } });
    for (const rate of ['', '-100', 'x', '20000']) expect(analyze('1', rate, 'periods', 'it')).toEqual({ ok: false, error: { code: 'rate', line: 0 } });
    expect(analyze('1\n'.repeat(MAX_FLOWS), '-99,99', 'periods', 'it')).toEqual({ ok: false, error: { code: 'rate', line: 0 } });
  });

  it('CSV', () => {
    expect(toCsv(ok('-100\n110', '10').rows, ['n', 'a, b', 'c', 'd', 'e'], 'it')).toBe('n;a, b;c;d;e\r\n0;-100,00;-100,00;-100,00;-100,00\r\n1;110,00;100,00;10,00;0,00\r\n');
    expect(toCsv(ok('-100', '10').rows, ['n', 'a, b'], 'en')).toContain('n,"a, b"\r\n');
  });
});
