// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { type SplitSettings, baseName, evenCuts, fixedCuts, planSplit, sizeRange, tileName, tileNumber } from './image-split';

const grid = (cols: number, rows: number): SplitSettings => ({ mode: 'grid', cols, rows, tileW: 1, tileH: 1 });
const size = (tileW: number, tileH: number): SplitSettings => ({ mode: 'size', cols: 1, rows: 1, tileW, tileH });

/** Ogni pixel dell'immagine sta in una e una sola tessera. */
function coverage(width: number, height: number, s: SplitSettings): boolean {
  const plan = planSplit(width, height, s);
  if (!plan.ok) return false;
  const hits = new Uint8Array(width * height);
  for (const t of plan.tiles) {
    for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) hits[y * width + x]++;
  }
  return hits.every((n) => n === 1);
}

describe('image-split', () => {
  it('divide in parti quasi uguali senza perdere pixel', () => {
    expect(evenCuts(1000, 3)).toEqual([0, 333, 666, 1000]);
    expect(coverage(1000, 701, grid(3, 4))).toBe(true);
    expect(coverage(7, 7, grid(7, 7))).toBe(true);
  });

  it('con riquadri in pixel tiene il resto nell’ultima fetta', () => {
    expect(fixedCuts(1000, 300)).toEqual([0, 300, 600, 900, 1000]);
    expect(coverage(1000, 650, size(300, 300))).toBe(true);
    const plan = planSplit(1000, 650, size(300, 300));
    expect(plan.ok && [plan.cols, plan.rows, plan.tiles.at(-1)?.w, plan.tiles.at(-1)?.h]).toEqual([4, 3, 100, 50]);
    const whole = planSplit(100, 50, size(500, 500));
    expect(whole.ok && whole.tiles).toEqual([{ row: 0, col: 0, x: 0, y: 0, w: 100, h: 50 }]);
  });

  it('rifiuta numeri non validi e troppe tessere', () => {
    expect(planSplit(100, 100, grid(0, 3))).toEqual({ ok: false, error: 'count' });
    expect(planSplit(100, 100, grid(2.5, 3))).toEqual({ ok: false, error: 'count' });
    expect(planSplit(100, 100, grid(NaN, 3))).toEqual({ ok: false, error: 'count' });
    expect(planSplit(100, 100, grid(51, 1))).toEqual({ ok: false, error: 'count' });
    expect(planSplit(2, 100, grid(3, 1))).toEqual({ ok: false, error: 'tooSmall' });
    expect(planSplit(1000, 1000, grid(21, 20))).toEqual({ ok: false, error: 'tooMany' });
    expect(planSplit(1000, 1000, size(0, 10))).toEqual({ ok: false, error: 'size' });
    expect(planSplit(6000, 6000, size(1, 1))).toEqual({ ok: false, error: 'tooMany' });
    expect(planSplit(20, 20, size(1, 1)).ok).toBe(true); // 400 riquadri: il massimo
  });

  it('numera in ordine di lettura o di pubblicazione', () => {
    expect([0, 1, 8].map((i) => tileNumber(i, 9, 'reading'))).toEqual([1, 2, 9]);
    expect([0, 1, 8].map((i) => tileNumber(i, 9, 'posting'))).toEqual([9, 8, 1]);
  });

  it('dà nomi ordinabili', () => {
    const t = { row: 0, col: 2, x: 0, y: 0, w: 1, h: 1 };
    expect(tileName('foto', t, 2, 9, 'reading', 'png')).toBe('foto-03-r1c3.png');
    expect(tileName('foto', t, 2, 120, 'posting', 'jpeg')).toBe('foto-118-r1c3.jpg');
    expect(baseName('C:\\tmp\\mia.foto.jpeg', 'x')).toBe('mia.foto');
    expect(baseName('.png', 'immagine')).toBe('immagine');
  });

  it('riassume le misure', () => {
    expect(sizeRange([333, 333, 334])).toBe('333–334');
    expect(sizeRange([200, 200])).toBe('200');
  });
});
