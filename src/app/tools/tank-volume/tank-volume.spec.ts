// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { capacity, checkShape, formatDuration, maxLevel, volumeAt } from './tank-volume';

describe('capacità', () => {
  it('calcola parallelepipedo, cilindri, sfera e cono', () => {
    expect(capacity('box', { length: 2, width: 1, height: 0.5 })).toBeCloseTo(1, 9);
    expect(capacity('vertical', { diameter: 2, height: 3 })).toBeCloseTo(3 * Math.PI, 9);
    expect(capacity('horizontal', { diameter: 2, length: 3 })).toBeCloseTo(3 * Math.PI, 9);
    expect(capacity('sphere', { diameter: 2 })).toBeCloseTo((4 / 3) * Math.PI, 9);
    expect(capacity('cone', { bottom: 0, top: 2, height: 3 })).toBeCloseTo(Math.PI, 9);
    expect(capacity('cone', { bottom: 2, top: 2, height: 3 })).toBeCloseTo(3 * Math.PI, 9);
  });
  it('calcola la piscina con fondo inclinato', () => {
    expect(capacity('pool', { length: 8, width: 4, shallow: 1, deep: 2 })).toBeCloseTo(48, 9);
    expect(capacity('pool', { length: 8, width: 4, shallow: 1.5, deep: 1.5 })).toBeCloseTo(48, 9);
  });
});

describe('a un certo livello', () => {
  it('cilindro orizzontale: segmento circolare', () => {
    const d = { diameter: 2, length: 1 };
    expect(volumeAt('horizontal', d, 1)).toBeCloseTo(Math.PI / 2, 9);
    expect(volumeAt('horizontal', d, 0.5)).toBeCloseTo(Math.PI / 3 - Math.sqrt(3) / 4, 9);
    expect(volumeAt('horizontal', d, 1.5)).toBeCloseTo(Math.PI - (Math.PI / 3 - Math.sqrt(3) / 4), 9);
    expect(volumeAt('horizontal', d, 0)).toBeCloseTo(0, 9);
  });
  it('sfera e cono a metà', () => {
    expect(volumeAt('sphere', { diameter: 2 }, 1)).toBeCloseTo((2 / 3) * Math.PI, 9);
    const cone = { bottom: 0, top: 2, height: 2 };
    expect(volumeAt('cone', cone, 1) / capacity('cone', cone)).toBeCloseTo(1 / 8, 9);
  });
  it('piscina: prisma triangolare e poi vasca piena', () => {
    const d = { length: 8, width: 4, shallow: 1, deep: 2 };
    expect(volumeAt('pool', d, 0.5)).toBeCloseTo(4, 9);
    expect(volumeAt('pool', d, 1)).toBeCloseTo(16, 9);
    expect(volumeAt('pool', d, 1.5)).toBeCloseTo(32, 9);
  });
  it('limita il livello fra zero e il massimo', () => {
    const d = { length: 1, width: 1, height: 1 };
    expect(volumeAt('box', d, 5)).toBe(1);
    expect(volumeAt('box', d, -1)).toBe(0);
    expect(maxLevel('sphere', { diameter: 3 })).toBe(3);
  });
});

describe('controlli e durate', () => {
  it('rifiuta un cono senza diametri e una piscina al contrario', () => {
    expect(checkShape('cone', { bottom: 0, top: 0, height: 1 })).toBe('cone');
    expect(checkShape('pool', { shallow: 2, deep: 1 })).toBe('pool');
    expect(checkShape('pool', { shallow: 0, deep: 1 })).toBeNull();
  });
  it('scrive le durate', () => {
    expect(formatDuration(0.75)).toBe('45 s');
    expect(formatDuration(3 + 1 / 3)).toBe('3 min 20 s');
    expect(formatDuration(119.999)).toBe('2 h 0 min');
    expect(formatDuration(3000)).toBe('50 h 0 min');
  });
});
