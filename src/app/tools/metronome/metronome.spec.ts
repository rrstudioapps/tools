// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_BPM, MIN_BPM, TAP_KEEP, addTap, clampInt, clickInterval, collectClicks, nextLevel, parseAccents, resizeAccents, tapBpm,
  type Config, type Cursor,
} from './metronome';

const cfg: Config = { bpm: 120, beats: 3, sub: 2, accents: ['a', 'n', 'm'] };
const start: Cursor = { time: 10, beat: 0, sub: 0 };

describe('intervalli e accenti', () => {
  it('a 60 BPM un battito dura un secondo, le terzine un terzo', () => {
    expect(clickInterval(60, 1)).toBe(1);
    expect(clickInterval(60, 3)).toBeCloseTo(1 / 3, 12);
    expect(clickInterval(120, 4)).toBe(0.125);
  });
  it('ridimensiona e legge gli accenti', () => {
    expect(resizeAccents(['a', 'm'], 4)).toEqual(['a', 'm', 'n', 'n']);
    expect(resizeAccents(['a', 'm', 'n'], 1)).toEqual(['a']);
    expect(parseAccents('amxz', 3)).toEqual(['a', 'm', 'n']);
    expect(parseAccents('', 2)).toEqual(['n', 'n']);
  });
  it('il livello gira fra i tre valori', () => {
    expect(nextLevel(nextLevel(nextLevel('a')))).toBe('a');
    expect(nextLevel('n')).toBe('m');
  });
  it('limita i valori', () => {
    expect(clampInt(10, MIN_BPM, MAX_BPM, 100)).toBe(30);
    expect(clampInt(999, MIN_BPM, MAX_BPM, 100)).toBe(300);
    expect(clampInt(Number.NaN, MIN_BPM, MAX_BPM, 100)).toBe(100);
    expect(clampInt(90.6, MIN_BPM, MAX_BPM, 100)).toBe(91);
  });
});

describe('collectClicks', () => {
  it('programma i colpi nella finestra, con accenti, suddivisioni e muti', () => {
    const r = collectClicks(start, 10, 1.6, cfg);
    expect(r.clicks.map((c) => c.sound)).toEqual(['a', 's', 'n', 's', 'm', 'm', 'a']);
    expect(r.clicks.map((c) => c.time)).toEqual([10, 10.25, 10.5, 10.75, 11, 11.25, 11.5]);
    expect(r.cursor).toEqual({ time: 11.75, beat: 0, sub: 1 });
  });
  it('finestre successive non ripetono né perdono colpi', () => {
    const a = collectClicks(start, 10, 0.3, cfg);
    const b = collectClicks(a.cursor, 10.2, 0.4, cfg);
    expect([...a.clicks, ...b.clicks].map((c) => c.time)).toEqual([10, 10.25, 10.5]);
  });
  it('nessuna deriva dopo dieci minuti', () => {
    let cursor = start;
    let last = 0;
    for (let now = 10; now < 610; now += 0.025) {
      const r = collectClicks(cursor, now, 0.1, { bpm: 120, beats: 4, sub: 1, accents: [] });
      cursor = r.cursor;
      last = r.clicks.at(-1)?.time ?? last;
    }
    expect((last - 10) % 0.5).toBeCloseTo(0, 6);
  });
  it('i colpi scaduti si saltano restando sulla griglia', () => {
    const r = collectClicks(start, 12.1, 0.2, cfg);
    expect(r.clicks.map((c) => c.time)).toEqual([12.25]);
    // 2,25 s = 9 suddivisioni: battito 2 (indice 1), seconda croma
    expect(r.clicks[0]).toMatchObject({ beat: 1, sub: 1 });
  });
  it('battiti ridotti mentre suona: si torna dentro la battuta', () => {
    const r = collectClicks({ time: 10, beat: 5, sub: 3 }, 10, 0.1, cfg);
    expect(r.clicks[0]).toMatchObject({ beat: 0, sub: 0, sound: 'a' });
  });
});

describe('tap tempo', () => {
  it('serve più di un tocco', () => {
    expect(tapBpm([])).toBeNull();
    expect(tapBpm([1000])).toBeNull();
  });
  it('media degli intervalli', () => {
    expect(tapBpm([0, 500, 1000, 1500])).toBe(120);
    expect(tapBpm([0, 1000])).toBe(60);
    expect(tapBpm([0, 100])).toBe(MAX_BPM);
  });
  it('tiene solo gli ultimi tocchi e ricomincia dopo una pausa', () => {
    let taps: number[] = [];
    for (let i = 0; i < 10; i++) taps = addTap(taps, i * 500);
    expect(taps).toHaveLength(TAP_KEEP);
    expect(addTap(taps, 20_000)).toEqual([20_000]);
    expect(addTap([100], 100)).toEqual([100]);
  });
});
