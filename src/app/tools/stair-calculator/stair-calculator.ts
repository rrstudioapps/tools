// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Intervallo della regola di comodità 2a + p (due alzate più una pedata), in cm. */
export const SUM_MIN = 62;
export const SUM_MAX = 64;
/** Valore centrale usato per ricavare la pedata dall'alzata. */
export const SUM_IDEAL = 63;
export const MAX_RISERS = 100;

export interface StairOptions {
  /** Pedata decisa dall'utente (cm); se manca si ricava dalla formula. */
  tread?: number | null;
  /** Spazio massimo in pianta (cm). */
  maxRun?: number | null;
}

export interface Stair {
  risers: number;
  rise: number;
  /** Le pedate sono una in meno delle alzate: l'ultima alzata arriva al piano. */
  treads: number;
  tread: number;
  run: number;
  /** Inclinazione in gradi. */
  angle: number;
  /** 2a + p in cm. */
  sum: number;
  /** Lunghezza in pendenza fra il primo e l'ultimo spigolo. */
  slope: number;
  comfortable: boolean;
  fits: boolean;
}

/** Numero di alzate che avvicina di più l'alzata desiderata (almeno 2). */
export const autoRisers = (height: number, targetRise: number): number =>
  Math.min(MAX_RISERS, Math.max(2, Math.round(height / targetRise)));

/** null se con quelle alzate non resta una pedata positiva. */
export function stair(height: number, risers: number, opts: StairOptions = {}): Stair | null {
  const rise = height / risers;
  const treads = risers - 1;
  let tread = opts.tread ?? SUM_IDEAL - 2 * rise;
  // se lo spazio è poco, la pedata calcolata si accorcia; quella scelta dall'utente non si tocca
  if (opts.tread == null && opts.maxRun != null) tread = Math.min(tread, opts.maxRun / treads);
  if (tread <= 0) return null;
  const run = treads * tread;
  const sum = 2 * rise + tread;
  return {
    risers,
    rise,
    treads,
    tread,
    run,
    angle: (Math.atan2(rise, tread) * 180) / Math.PI,
    sum,
    slope: treads * Math.hypot(rise, tread),
    comfortable: sum >= SUM_MIN - 1e-9 && sum <= SUM_MAX + 1e-9,
    fits: opts.maxRun == null || run <= opts.maxRun + 1e-9,
  };
}

/** Soluzioni con un numero di alzate vicino a quello scelto. */
export function alternatives(height: number, risers: number, opts: StairOptions = {}, span = 3): Stair[] {
  const out: Stair[] = [];
  for (let n = Math.max(2, risers - span); n <= Math.min(MAX_RISERS, risers + span); n++) {
    const s = stair(height, n, opts);
    if (s) out.push(s);
  }
  return out;
}

export interface Drawing {
  viewBox: string;
  /** Profilo dei gradini chiuso fino a terra, in cm (asse y verso il basso). */
  profile: string;
  ground: { x1: number; x2: number; y: number };
  floor: { x1: number; x2: number; y: number };
  font: number;
  runLabel: { x: number; y: number };
  heightLabel: { x: number; y: number };
}

/** Sezione in scala: le coordinate sono in cm, lo stesso fattore in orizzontale e in verticale. */
export function drawing(s: Stair): Drawing {
  const height = s.rise * s.risers;
  const size = Math.max(s.run, height);
  const pad = size * 0.12;
  const font = size / 22;
  const r = (n: number) => Math.round(n * 100) / 100;
  const points: [number, number][] = [[0, height]];
  for (let i = 1; i <= s.risers; i++) {
    const x = (i - 1) * s.tread;
    points.push([x, height - i * s.rise]);
    if (i < s.risers) points.push([x + s.tread, height - i * s.rise]);
  }
  points.push([s.run, height]);
  return {
    viewBox: [-pad * 1.6, -pad, s.run + pad * 2.6 + s.tread, height + pad * 2].map(r).join(' '),
    profile: points.map(([x, y]) => `${r(x)},${r(y)}`).join(' '),
    ground: { x1: r(-pad), x2: r(s.run + s.tread), y: r(height) },
    floor: { x1: r(s.run), x2: r(s.run + s.tread + pad), y: 0 },
    font: r(font),
    runLabel: { x: r(s.run / 2), y: r(height + font * 1.4) },
    heightLabel: { x: r(-pad * 1.1), y: r(height / 2) },
  };
}
