// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { LEVELS, MAX_DISKS, UNITS, computeRaid, defaultGroups, type Level, type RaidResult } from './raid-calculator';

const T = UNITS.TB;
const run = (level: Level, count: number, groups = 1, size = 4 * T) => computeRaid(level, [{ count, size }], groups) as RaidResult;
const summary = (r: RaidResult) => [r.usable / T, r.safeFailures, r.maxFailures];

describe('capacità e guasti (formule standard SNIA / OpenZFS)', () => {
  it.each<[Level, number, number, number, number, number]>([
    ['raid0', 4, 1, 16, 0, 0],
    ['raid1', 2, 1, 4, 1, 1],
    ['raid1', 3, 1, 4, 2, 2],
    ['raid5', 4, 1, 12, 1, 1],
    ['raid6', 6, 1, 16, 2, 2],
    ['raid10', 8, 1, 16, 1, 4],
    ['raid50', 6, 2, 16, 1, 2],
    ['raid50', 12, 3, 36, 1, 3],
    ['raid60', 8, 2, 16, 2, 4],
    ['raidz1', 3, 1, 8, 1, 1],
    ['raidz2', 6, 1, 16, 2, 2],
    ['raidz3', 8, 1, 20, 3, 3],
    ['raidz2', 12, 2, 32, 2, 4],
  ])('%s con %i dischi e %i gruppi', (level, count, groups, usable, safe, max) => {
    expect(summary(run(level, count, groups))).toEqual([usable, safe, max]);
  });

  it('con dischi diversi conta il più piccolo e mostra lo spazio sprecato', () => {
    const r = computeRaid('raid5', [{ count: 2, size: 4 * T }, { count: 2, size: 8 * T }]) as RaidResult;
    expect([r.raw / T, r.usable / T, r.redundancy / T, r.unused / T]).toEqual([24, 12, 4, 8]);
    expect(r.efficiency).toBe(0.5);
  });

  it('gli spare non aggiungono spazio e abbassano l\'efficienza', () => {
    const r = computeRaid('raid6', [{ count: 4, size: 4 * T }], 1, { count: 1, size: 4 * T }) as RaidResult;
    expect([r.usable / T, r.spare / T, r.efficiency, r.smallSpare]).toEqual([8, 4, 0.4, false]);
    expect((computeRaid('raid5', [{ count: 3, size: 4 * T }], 1, { count: 1, size: 2 * T }) as RaidResult).smallSpare).toBe(true);
  });

  it('TiB e TB non sono la stessa cosa', () => {
    expect(UNITS.TiB / UNITS.TB).toBeCloseTo(1.099511627776, 12);
  });
});

describe('errori', () => {
  const err = (level: Level, count: number, groups = 1) => (computeRaid(level, [{ count, size: T }], groups) as { error?: string }).error;
  it('minimo di dischi', () => {
    expect([err('raid0', 1), err('raid1', 1), err('raid5', 2), err('raid6', 3), err('raid10', 2), err('raid50', 5, 2), err('raid60', 7, 2), err('raidz3', 3)]).toEqual(Array(8).fill('tooFew'));
  });
  it('gruppi e parità dei dischi', () => {
    expect(err('raid10', 5)).toBe('odd');
    expect(err('raid50', 8, 1)).toBe('badGroups');
    expect(err('raid50', 7, 2)).toBe('uneven');
    expect(err('raid50', 6, 3)).toBe('perGroup');
    expect(err('raidz2', 6, 0)).toBe('badGroups');
  });
  it('dati non validi e limiti', () => {
    expect(computeRaid('raid0', [])).toEqual({ error: 'noDisks' });
    for (const d of [{ count: 0, size: T }, { count: 1.5, size: T }, { count: 2, size: 0 }, { count: 2, size: Infinity }, { count: 2, size: NaN }])
      expect(computeRaid('raid0', [d])).toEqual({ error: 'badDisk' });
    expect(computeRaid('raid5', [{ count: 3, size: T }], 1, { count: 0, size: T })).toEqual({ error: 'badDisk' });
    expect(err('raid0', MAX_DISKS + 1)).toBe('tooMany');
  });
  it('i gruppi si ignorano dove non servono', () => {
    expect(run('raid5', 4, 7).groups).toBe(1);
  });
});

describe('gruppi predefiniti', () => {
  it('sceglie il più piccolo che funziona', () => {
    expect([defaultGroups('raid50', 6), defaultGroups('raid50', 9), defaultGroups('raid60', 12), defaultGroups('raidz2', 7), defaultGroups('raid50', 4)]).toEqual([2, 3, 2, 1, 2]);
    for (const level of LEVELS) expect(defaultGroups(level, 24)).toBeGreaterThanOrEqual(1);
  });
});
