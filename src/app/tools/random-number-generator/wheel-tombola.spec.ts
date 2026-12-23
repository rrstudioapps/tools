// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import type { U32 } from './random-number-generator';
import {
  drawTombola, parseEntries, pickIndex, rotationFor, sliceBounds, slicePath, TOMBOLA_MAX,
  type WheelEntry,
} from './wheel-tombola';

/** Sorgente ripetibile (mulberry32). */
function seeded(seed: number): U32 {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}
/** Sorgente che restituisce valori fissi, in ciclo. */
const fixed = (...v: number[]): U32 => {
  let i = 0;
  return () => v[i++ % v.length];
};

describe('parseEntries', () => {
  it('legge nomi e pesi, uno per riga', () => {
    const r = parseEntries('Anna\nBruno*3\n  Carla * 2  \n\n');
    expect(r.entries).toEqual([
      { name: 'Anna', weight: 1 },
      { name: 'Bruno', weight: 3 },
      { name: 'Carla', weight: 2 },
    ]);
    expect(r.invalid).toEqual([]);
  });
  it('segnala i pesi non validi e non li include', () => {
    const r = parseEntries('Anna*0\nBruno*1001\nCarla');
    expect(r.entries.map((e) => e.name)).toEqual(['Carla']);
    expect(r.invalid).toEqual(['Anna', 'Bruno']);
  });
  it('un asterisco senza numero resta nel nome', () => {
    expect(parseEntries('a*b\n*3').entries).toEqual([
      { name: 'a*b', weight: 1 },
      { name: '*3', weight: 1 },
    ]);
  });
  it('limita il numero di voci', () => {
    const r = parseEntries(Array.from({ length: 205 }, (_, i) => 'n' + i).join('\n'));
    expect(r.entries).toHaveLength(200);
    expect(r.tooMany).toBe(true);
  });
  it('testo vuoto: nessuna voce', () => {
    expect(parseEntries('  \n\n').entries).toEqual([]);
  });
});

describe('pickIndex', () => {
  const entries: WheelEntry[] = [
    { name: 'A', weight: 1 },
    { name: 'B', weight: 3 },
  ];
  it('rispetta i pesi: con totale 4 i valori 0 -> A, 1..3 -> B', () => {
    expect(pickIndex(entries, new Set(), fixed(0))).toBe(0);
    expect(pickIndex(entries, new Set(), fixed(1))).toBe(1);
    expect(pickIndex(entries, new Set(), fixed(3))).toBe(1);
  });
  it('la frequenza segue i pesi (circa 75% per B)', () => {
    const u = seeded(7);
    let b = 0;
    for (let i = 0; i < 4000; i++) if (pickIndex(entries, new Set(), u) === 1) b++;
    expect(b / 4000).toBeGreaterThan(0.72);
    expect(b / 4000).toBeLessThan(0.78);
  });
  it('salta le voci escluse e senza voci restituisce -1', () => {
    const u = seeded(3);
    for (let i = 0; i < 50; i++) expect(pickIndex(entries, new Set([1]), u)).toBe(0);
    expect(pickIndex(entries, new Set([0, 1]), u)).toBe(-1);
    expect(pickIndex([], new Set())).toBe(-1);
  });
  it('senza ripetizione estrae tutte le voci una volta sola', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map((name, i) => ({ name, weight: i + 1 }));
    const out = new Set<number>();
    const u = seeded(11);
    for (let i = 0; i < many.length; i++) {
      const idx = pickIndex(many, out, u);
      expect(out.has(idx)).toBe(false);
      out.add(idx);
    }
    expect(out.size).toBe(5);
  });
});

describe('geometria della ruota', () => {
  it('gli spicchi sono proporzionali ai pesi e coprono 360 gradi', () => {
    const s = sliceBounds([{ name: 'A', weight: 1 }, { name: 'B', weight: 3 }]);
    expect(s[0]).toEqual({ start: 0, end: 90 });
    expect(s[1]).toEqual({ start: 90, end: 360 });
  });
  it('la rotazione porta l\'angolo scelto sotto l\'indicatore e cresce sempre', () => {
    for (const current of [0, 100, 725.5]) {
      for (const angle of [0, 45, 359]) {
        const r = rotationFor(current, angle, 5);
        expect(r).toBeGreaterThan(current + 5 * 360 - 1);
        expect(((r % 360) + (angle % 360)) % 360).toBe(0);
      }
    }
  });
  it('il tracciato di uno spicchio unico è un cerchio e gli archi grandi hanno il flag', () => {
    expect(slicePath(100, 100, 90, 0, 360)).toContain('A 90 90 0 1 1');
    expect(slicePath(100, 100, 90, 0, 270)).toMatch(/A 90 90 0 1 1 /);
    expect(slicePath(100, 100, 90, 0, 90)).toMatch(/A 90 90 0 0 1 /);
  });
});

describe('tombola', () => {
  it('estrae tutti i 90 numeri una sola volta e poi si ferma', () => {
    const u = seeded(2);
    const drawn: number[] = [];
    for (;;) {
      const n = drawTombola(drawn, u);
      if (n === null) break;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(TOMBOLA_MAX);
      expect(drawn).not.toContain(n);
      drawn.push(n);
    }
    expect(drawn).toHaveLength(90);
    expect(new Set(drawn).size).toBe(90);
  });
  it('con pochi numeri rimasti estrae solo quelli', () => {
    const drawn = Array.from({ length: 88 }, (_, i) => i + 1);
    for (let i = 0; i < 20; i++) expect([89, 90]).toContain(drawTombola(drawn, seeded(i)));
  });
});
