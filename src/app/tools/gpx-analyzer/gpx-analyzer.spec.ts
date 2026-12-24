// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { GeoPoint } from '../geo-converter/geo-converter';
import {
  KM, MAX_SPLITS, analyze, climb, formatDuration, haversine, length, pointCount, prepareExport, profilePaths, simplify, smoothElevation,
  trackOf, trackPaths, trimEnds, type Track,
} from './gpx-analyzer';

/** Un grado di longitudine all'equatore con il raggio medio IUGG: 111 195,08 m. */
const DEG = 111195.0802;
/** Punti lungo l'equatore ogni `step` metri e ogni `every` secondi. */
function line(count: number, step = 100, every = 20, ele?: (i: number) => number): GeoPoint[] {
  return Array.from({ length: count }, (_, i) => ({
    lat: 0,
    lon: (i * step) / DEG,
    time: new Date(Date.UTC(2026, 0, 1, 10) + i * every * 1000).toISOString(),
    ...(ele ? { ele: ele(i) } : {}),
  }));
}

describe('gpx-analyzer', () => {
  it('distanza con la formula dell’emisenoverso', () => {
    expect(haversine({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(DEG, 2);
    expect(haversine({ lat: 0, lon: 0 }, { lat: 0, lon: 180 })).toBeCloseTo(Math.PI * 6371008.8, 2);
  });

  it('non conta il salto fra due segmenti', () => {
    const t: Track = [line(2), [{ lat: 10, lon: 10 }, { lat: 10, lon: 10 }]];
    expect(length(t)).toBeCloseTo(100, 5);
    expect(analyze(t, 'none', KM).distance).toBeCloseTo(100, 5);
  });

  it('usa le tracce e solo in mancanza le rotte', () => {
    const p = [{ lat: 1, lon: 1 }];
    const route = { kind: 'route' as const, name: '', desc: '', parts: [p] };
    expect(pointCount(trackOf([route]))).toBe(1);
    expect(trackOf([route, { ...route, kind: 'track', parts: [[...p, ...p]] }])[0]).toHaveLength(2);
    expect(trackOf([{ ...route, kind: 'point' }])).toEqual([]);
  });

  it('dislivello con soglia', () => {
    const ele = [100, 102, 101, 103, 110, 108, 90];
    expect(climb(ele, 0)).toEqual({ gain: 11, loss: 21 });
    expect(climb(ele, 5)).toEqual({ gain: 10, loss: 20 });
    expect(climb([], 3)).toEqual({ gain: 0, loss: 0 });
  });

  it('la media mobile toglie il rumore e lascia gli estremi', () => {
    const seg = line(21, 10, 1, (i) => 100 + (i % 2) * 4);
    const d = seg.map((_, i) => i * 10);
    const out = smoothElevation(seg, d, 100);
    expect(out[0].ele).toBe(100);
    expect(Math.abs(out[10].ele - 102)).toBeLessThan(0.5);
    const noisy = analyze([seg], 'none', KM).gain!;
    expect(noisy).toBe(40);
    expect(analyze([seg], 'medium', KM).gain).toBeLessThan(5);
  });

  it('tempi, velocità e parziali', () => {
    const s = analyze([line(26, 100, 20, (i) => 200 + i * 2)], 'none', KM);
    expect(s.distance).toBeCloseTo(2500, 3);
    expect(s.totalTime).toBe(500);
    expect(s.movingTime).toBe(500);
    expect(s.avgSpeed).toBeCloseTo(5, 6);
    expect(s.maxSpeed).toBeCloseTo(5, 6);
    expect(s.gain).toBe(50);
    expect([s.minEle, s.maxEle]).toEqual([200, 250]);
    expect(s.splits.map((x) => Math.round(x.distance))).toEqual([1000, 1000, 500]);
    expect(s.splits.map((x) => Math.round(x.time!))).toEqual([200, 200, 100]);
    expect(s.splits.map((x) => Math.round(x.eleDiff!))).toEqual([20, 20, 10]);
  });

  it('le soste non contano nel tempo in movimento', () => {
    const t = line(3);
    t.push({ ...t[2], time: '2026-01-01T10:10:40.000Z' });
    const s = analyze([t], 'none', KM);
    expect(s.totalTime).toBe(640);
    expect(s.movingTime).toBe(40);
    expect(s.movingSpeed).toBeCloseTo(5, 6);
  });

  it('la pausa fra segmenti resta fuori dai parziali', () => {
    const a = line(6);
    const b = line(6).map((p) => ({ ...p, time: p.time!.replace('T10', 'T11') }));
    const s = analyze([a, b], 'none', KM);
    expect(s.totalTime).toBe(3700);
    expect(s.splits).toHaveLength(1);
    expect(s.splits[0].time).toBeCloseTo(200, 6);
  });

  it('senza quote né orari', () => {
    const s = analyze([[{ lat: 0, lon: 0 }, { lat: 0, lon: 0.01 }]], 'medium', KM);
    expect([s.gain, s.totalTime, s.movingTime, s.avgSpeed, s.maxSpeed, s.minEle]).toEqual([null, null, null, null, null, null]);
    expect(s.splits[0]).toMatchObject({ time: null, eleDiff: null });
  });

  it('limita i parziali di un file con salti assurdi', () => {
    const t: Track = [Array.from({ length: 2000 }, (_, i) => ({ lat: 0, lon: i % 2 ? 90 : 0 }))];
    expect(analyze(t, 'none', KM).splits).toHaveLength(MAX_SPLITS);
  });

  it('taglia gli estremi', () => {
    const t = trimEnds([line(11)], 250);
    expect(pointCount(t)).toBe(5);
    expect(t[0][0].lon).toBeCloseTo(300 / DEG, 9);
    expect(trimEnds([line(11)], 600)).toEqual([]);
    expect(pointCount(trimEnds([line(11)], 0))).toBe(11);
  });

  it('Douglas-Peucker tiene solo i punti che si scostano', () => {
    const seg = [{ lat: 0, lon: 0 }, { lat: 0.00001, lon: 0.001 }, { lat: 0.001, lon: 0.002 }, { lat: 0, lon: 0.003 }, { lat: 0, lon: 0.004 }];
    expect(simplify(seg, 5)).toEqual([seg[0], seg[1], seg[2], seg[3], seg[4]]);
    expect(simplify(seg, 200)).toEqual([seg[0], seg[4]]);
    expect(simplify(line(50), 1)).toHaveLength(2);
    expect(simplify(seg, 0)).toEqual(seg);
    // andata e ritorno: il punto più lontano resta anche se sta sulla stessa retta
    expect(simplify([seg[0], seg[4], seg[0]], 10)).toHaveLength(3);
  });

  it('prepara il file da scaricare', () => {
    const out = prepareExport([line(11)], { trim: 100, tolerance: 2, noTimes: true });
    expect(out[0]).toHaveLength(2);
    expect(out[0][0]).not.toHaveProperty('time');
  });

  it('disegni SVG', () => {
    const [path] = trackPaths([[line(3)]], 100, 50, 10);
    expect(path).toBe('M10.0 25.0L50.0 25.0L90.0 25.0');
    expect(trackPaths([[]], 100, 50)).toEqual(['']);
    expect(profilePaths([{ d: 0, ele: 0 }, { d: 10, ele: 20 }], 100, 48).line).toBe('M0.0 44.0L100.0 4.0');
    expect(profilePaths([], 100, 48).area).toBe('');
  });

  it('durate', () => {
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(3723.4)).toBe('1:02:03');
  });
});
