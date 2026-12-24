// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';
import { type CutInput, type Job, type Plan, groupSheets, optimize, parseJob, toCsv, csvCell } from './cut-list-optimizer';

const parse = (s: string) => parseDecimal(s, 'it');
const job = (i: Partial<CutInput>): Job => {
  const r = parseJob({ mode: 'sheet', pieces: '', stock: '', kerf: '', rotate: true, ...i }, parse);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r.job;
};

/** Le proprietà che ogni piano deve rispettare. */
function check(j: Job, plan: Plan): void {
  const placed = j.pieces.map(() => 0);
  const used = j.stock.map(() => 0);
  for (const s of plan.sheets) {
    const stock = j.stock[s.stock];
    used[s.stock]++;
    s.placements.forEach((p, i) => {
      placed[p.piece]++;
      const piece = j.pieces[p.piece];
      expect(p.rotated ? [p.h, p.w] : [p.w, p.h]).toEqual([piece.w, piece.h]);
      if (p.rotated) expect(piece.rotate).toBe(true);
      expect(p.x >= 0 && p.y >= 0 && p.x + p.w <= stock.w && p.y + p.h <= stock.h).toBe(true);
      for (const q of s.placements.slice(i + 1)) {
        const apart = p.x + p.w + j.kerf <= q.x || q.x + q.w + j.kerf <= p.x || p.y + p.h + j.kerf <= q.y || q.y + q.h + j.kerf <= p.y;
        expect(apart).toBe(true);
      }
      for (const o of s.offcuts) {
        const apart = p.x + p.w + j.kerf <= o.x || o.x + o.w + j.kerf <= p.x || p.y + p.h + j.kerf <= o.y || o.y + o.h + j.kerf <= p.y;
        expect(apart).toBe(true);
      }
    });
    for (const o of s.offcuts) expect(o.x + o.w <= stock.w && o.y + o.h <= stock.h && o.w > 0 && o.h > 0).toBe(true);
  }
  for (const u of plan.unplaced) placed[u.piece] += u.count;
  expect(placed).toEqual(j.pieces.map((p) => p.qty));
  used.forEach((n, i) => expect(n).toBeLessThanOrEqual(j.stock[i].qty));
}

describe('parseJob', () => {
  it('legge misure, quantità, nome e venatura', () => {
    const j = job({ pieces: '600x400 3 Fianco\n\n300,5 × 200 Anta !\n100 50', stock: '2800;2070;2', kerf: '3,2' });
    expect(j.pieces).toEqual([
      { w: 60000, h: 40000, qty: 3, label: 'Fianco', rotate: true },
      { w: 30050, h: 20000, qty: 1, label: 'Anta', rotate: false },
      { w: 10000, h: 5000, qty: 1, label: '', rotate: true },
    ]);
    expect(j.stock).toEqual([{ w: 280000, h: 207000, qty: 2, label: '' }]);
    expect(j.kerf).toBe(320);
  });

  it('legge le barre, con quantità di materiale illimitata se manca', () => {
    const j = job({ mode: 'bar', pieces: '1.200 4 Traverso', stock: '6000' });
    expect(j.pieces[0]).toMatchObject({ w: 120000, h: 1, qty: 4, rotate: false });
    expect(j.stock[0].qty).toBe(Infinity);
  });

  it('segnala le righe sbagliate invece di ignorarle', () => {
    const r = parseJob({ mode: 'sheet', pieces: '600\nabc\n10x10 2,5\n0x5\n5x5 999', stock: '', kerf: '-1', rotate: true }, parse);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual([
      { where: 'pieces', code: 'syntax', line: 1 },
      { where: 'pieces', code: 'syntax', line: 2 },
      { where: 'pieces', code: 'qty', line: 3 },
      { where: 'pieces', code: 'size', line: 4 },
      { where: 'pieces', code: 'qty', line: 5 },
      { where: 'stock', code: 'empty', line: 0 },
      { where: 'kerf', code: 'kerf', line: 0 },
    ]);
  });

  it('in 1D non accetta «x» come separatore della quantità e applica i limiti', () => {
    expect(parseJob({ mode: 'bar', pieces: '100 x3', stock: '600', kerf: '', rotate: false }, parse).ok).toBe(false);
    const many = parseJob({ mode: 'bar', pieces: '1 300\n1 101', stock: '600', kerf: '', rotate: false }, parse);
    expect(many.ok ? [] : many.errors).toEqual([{ where: 'pieces', code: 'pieces', line: 0 }]);
  });
});

describe('optimize 1D', () => {
  it('riempie le barre tenendo conto della lama', () => {
    const exact = job({ mode: 'bar', pieces: '50 2', stock: '100' });
    expect(optimize(exact).sheets).toHaveLength(1);
    const kerf = job({ mode: 'bar', pieces: '50 2', stock: '100', kerf: '3' });
    const plan = optimize(kerf);
    check(kerf, plan);
    expect(plan.sheets).toHaveLength(2);
    // 48,5 + 3 + 48,5 = 100: ci stanno esattamente
    expect(optimize(job({ mode: 'bar', pieces: '48,5 2', stock: '100', kerf: '3' })).sheets).toHaveLength(1);
  });

  it('sceglie fra più misure di materiale', () => {
    const j = job({ mode: 'bar', pieces: '40 2\n30', stock: '300\n80\n30' });
    const plan = optimize(j);
    check(j, plan);
    expect(plan.stockArea).toBe(11000); // una da 80 e una da 30, in centesimi per altezza 1
  });

  it('elenca i pezzi troppo lunghi e quelli senza materiale', () => {
    const j = job({ mode: 'bar', pieces: '700\n400 3', stock: '600 2' });
    const plan = optimize(j);
    check(j, plan);
    expect(plan.unplaced).toEqual([
      { piece: 0, count: 1, reason: 'size' },
      { piece: 1, count: 1, reason: 'stock' },
    ]);
  });
});

describe('optimize 2D', () => {
  it('quattro quarti riempiono il pannello senza lama, non con la lama', () => {
    const full = job({ pieces: '50x50 4', stock: '100x100' });
    const plan = optimize(full);
    check(full, plan);
    expect(plan.sheets).toHaveLength(1);
    expect(plan.usedArea).toBe(plan.stockArea);
    const kerf = job({ pieces: '50x50 4', stock: '100x100', kerf: '1' });
    check(kerf, optimize(kerf));
    expect(optimize(kerf).sheets).toHaveLength(4);
  });

  it('ruota solo quando è permesso', () => {
    const free = job({ pieces: '20x90', stock: '100x50' });
    expect(optimize(free).sheets[0].placements[0]).toMatchObject({ rotated: true, w: 9000, h: 2000 });
    for (const j of [job({ pieces: '20x90', stock: '100x50', rotate: false }), job({ pieces: '20x90 !', stock: '100x50' })]) {
      expect(optimize(j).unplaced).toEqual([{ piece: 0, count: 1, reason: 'size' }]);
      expect(optimize(j).sheets).toEqual([]);
    }
  });

  it('rispetta le proprietà su lavori casuali', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let t = 0; t < 40; t++) {
      const pieces = Array.from({ length: 1 + rnd(8) }, () => `${1 + rnd(120)}x${1 + rnd(90)} ${1 + rnd(6)}${rnd(4) ? '' : ' !'}`).join('\n');
      const stock = Array.from({ length: 1 + rnd(3) }, () => `${40 + rnd(100)}x${30 + rnd(80)}${rnd(2) ? '' : ' 2'}`).join('\n');
      const j = job({ pieces, stock, kerf: String(rnd(4)), rotate: rnd(3) > 0 });
      check(j, optimize(j));
    }
  });

  it('regge il numero massimo di pezzi', () => {
    const j = job({ pieces: Array.from({ length: 100 }, (_, i) => `${100 + i * 3}x${80 + i} 4`).join('\n'), stock: '2800x2070\n2000x1000', kerf: '3' });
    const plan = optimize(j);
    check(j, plan);
    expect(plan.unplaced).toEqual([]);
  });
});

describe('raggruppamento e CSV', () => {
  it('raccoglie i fogli uguali', () => {
    const plan = optimize(job({ mode: 'bar', pieces: '60 3', stock: '100' }));
    expect(groupSheets(plan.sheets).map((g) => g.count)).toEqual([3]);
  });

  it('neutralizza le formule e mette le virgolette', () => {
    expect(csvCell('=1+1', ',')).toBe("'=1+1");
    expect(csvCell('a;"b"', ';')).toBe('"a;""b"""');
    const j = job({ mode: 'bar', pieces: '60 1 @x', stock: '100' });
    const csv = toCsv(j, optimize(j), { separator: ';', header: ['b', 'm', 'n', 'nome', 'l', 'da'], size: (c) => String(c / 100), yes: 's', no: 'n' });
    expect(csv).toBe("b;m;n;nome;l;da\r\n1;100;1;'@x;60;0\r\n");
  });
});
