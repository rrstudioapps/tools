// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Calcoli su una traccia GPS: distanze, quote, velocità, parziali, semplificazione, taglio degli estremi e disegni.
import type { Feature, GeoPoint } from '../geo-converter/geo-converter';

/** Segmenti di una traccia: fra un segmento e l'altro non si contano né strada né tempo. */
export type Track = GeoPoint[][];

export type Smoothing = 'none' | 'light' | 'medium' | 'strong';
/** Finestra della media mobile (metri di percorso) e soglia sotto cui un saliscendi è considerato rumore (metri). */
export const SMOOTHING: Record<Smoothing, { window: number; threshold: number }> = {
  none: { window: 0, threshold: 0 },
  light: { window: 30, threshold: 1 },
  medium: { window: 80, threshold: 3 },
  strong: { window: 160, threshold: 5 },
};

/** Sotto questa velocità (m/s, circa 1 km/h) si considera di essere fermi. */
export const MOVING_SPEED = 0.3;
/** La velocità massima si misura su almeno questi secondi, per non premiare i salti del GPS. */
export const MAX_SPEED_WINDOW = 10;
export const KM = 1000;
export const MILE = 1609.344;
/** Un file con salti assurdi fra i punti non deve generare milioni di parziali. */
export const MAX_SPLITS = 10_000;

const R = 6371008.8; // raggio medio terrestre (IUGG)
const RAD = Math.PI / 180;

export function haversine(a: GeoPoint, b: GeoPoint): number {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Le tracce del file; se non ce ne sono, le rotte. */
export function trackOf(features: readonly Feature[]): Track {
  const tracks = features.filter((f) => f.kind === 'track');
  return (tracks.length > 0 ? tracks : features.filter((f) => f.kind === 'route')).flatMap((f) => f.parts);
}

export function pointCount(track: Track): number {
  return track.reduce((n, s) => n + s.length, 0);
}

/** Distanze progressive (metri) di ogni punto, continue da un segmento all'altro. */
export function cumulative(track: Track): number[][] {
  let total = 0;
  return track.map((seg) => seg.map((p, i) => (i === 0 ? total : (total += haversine(seg[i - 1], p)))));
}

export function length(track: Track): number {
  return track.reduce((sum, seg) => sum + seg.reduce((s, p, i) => (i === 0 ? 0 : s + haversine(seg[i - 1], p)), 0), 0);
}

interface Sample {
  d: number;
  ele: number;
}

/** Quote di un segmento con media mobile centrata sulla distanza; i punti senza quota sono saltati. */
export function smoothElevation(seg: readonly GeoPoint[], dist: readonly number[], window: number): Sample[] {
  const raw: Sample[] = [];
  seg.forEach((p, i) => {
    if (p.ele !== undefined) raw.push({ d: dist[i], ele: p.ele });
  });
  if (window <= 0) return raw;
  const half = window / 2;
  let from = 0;
  let to = 0;
  let sum = 0;
  return raw.map((s, i) => {
    while (to < raw.length && raw[to].d <= s.d + half) sum += raw[to++].ele;
    while (raw[from].d < s.d - half) sum -= raw[from++].ele;
    // gli estremi restano quelli misurati: la finestra lì è tutta da un lato e li appiattirebbe
    return i === 0 || i === raw.length - 1 ? s : { d: s.d, ele: sum / (to - from) };
  });
}

/** Dislivello positivo e negativo: un cambio di quota conta solo quando supera la soglia dall'ultimo riferimento. */
export function climb(ele: readonly number[], threshold: number): { gain: number; loss: number } {
  let gain = 0;
  let loss = 0;
  let ref = ele[0];
  for (const e of ele) {
    const diff = e - ref;
    if (diff === 0 || Math.abs(diff) < threshold) continue;
    if (diff > 0) gain += diff;
    else loss -= diff;
    ref = e;
  }
  return { gain, loss };
}

export interface Split {
  n: number;
  /** Lunghezza del tratto in metri (l'ultimo può essere più corto). */
  distance: number;
  /** Secondi; null senza orari. */
  time: number | null;
  /** Quota finale meno quota iniziale (lisciata); null senza quote. */
  eleDiff: number | null;
}

export interface Stats {
  points: number;
  segments: number;
  distance: number;
  gain: number | null;
  loss: number | null;
  minEle: number | null;
  maxEle: number | null;
  /** Secondi dal primo all'ultimo orario, pause comprese. */
  totalTime: number | null;
  movingTime: number | null;
  /** m/s */
  avgSpeed: number | null;
  movingSpeed: number | null;
  maxSpeed: number | null;
  splits: Split[];
  profile: Sample[];
}

const seconds = (p: GeoPoint): number | null => {
  const t = p.time ? Date.parse(p.time) : NaN;
  return Number.isNaN(t) ? null : t / 1000;
};

/** Valore di y in x, interpolato in una serie con x crescenti; agli estremi resta costante. */
function interpolate(xs: readonly number[], ys: readonly number[], x: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  if (x <= xs[lo]) return ys[lo];
  if (x >= xs[hi]) return ys[hi];
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid;
  }
  return ys[lo] + ((ys[hi] - ys[lo]) * (x - xs[lo])) / (xs[hi] - xs[lo] || 1);
}

export function analyze(track: Track, smoothing: Smoothing, unit: number): Stats {
  const { window, threshold } = SMOOTHING[smoothing];
  const dist = cumulative(track);
  let distance = 0;
  let gain = 0;
  let loss = 0;
  const profile: Sample[] = [];
  let first: number | null = null;
  let last: number | null = null;
  let movingTime = 0;
  let movingDist = 0;
  let timedDist = 0;
  let maxSpeed = 0;
  let timed = false;
  // orologio dei soli segmenti (senza le pause fra uno e l'altro), in funzione della distanza
  const clockD: number[] = [];
  const clockT: number[] = [];
  let clock = 0;

  track.forEach((seg, s) => {
    const d = dist[s];
    if (seg.length === 0) return;
    distance = d[d.length - 1];
    const ele = smoothElevation(seg, d, window);
    if (ele.length > 0) {
      const c = climb(ele.map((e) => e.ele), threshold);
      gain += c.gain;
      loss += c.loss;
      for (const e of ele) profile.push(e);
    }
    const times: { d: number; t: number }[] = [];
    seg.forEach((p, i) => {
      const t = seconds(p);
      // gli orari che tornano indietro sono errori del file: si ignorano
      if (t !== null && (times.length === 0 || t >= times[times.length - 1].t)) times.push({ d: d[i], t });
    });
    if (times.length === 0) return;
    first = first === null ? times[0].t : Math.min(first, times[0].t);
    last = last === null ? times[times.length - 1].t : Math.max(last, times[times.length - 1].t);
    let j = 0;
    times.forEach((a, i) => {
      clockD.push(a.d);
      clockT.push(clock + (a.t - times[0].t));
      while (j < times.length && times[j].t - a.t < MAX_SPEED_WINDOW) j++;
      if (j < times.length) maxSpeed = Math.max(maxSpeed, (times[j].d - a.d) / (times[j].t - a.t));
      if (i === 0) return;
      const dt = a.t - times[i - 1].t;
      const dd = a.d - times[i - 1].d;
      timedDist += dd;
      if (dt > 0) {
        timed = true;
        if (dd / dt >= MOVING_SPEED) {
          movingTime += dt;
          movingDist += dd;
        }
      }
    });
    clock += times[times.length - 1].t - times[0].t;
  });

  const hasEle = profile.length > 0;
  const totalTime = timed && first !== null && last !== null ? last - first : null;
  const profD = profile.map((p) => p.d);
  const profE = profile.map((p) => p.ele);
  const splits: Split[] = [];
  // un avanzo sotto il metro non fa un parziale a sé
  for (let n = 1, start = 0; distance - start >= 1 && n <= MAX_SPLITS; n++, start += unit) {
    const end = Math.min(distance, start + unit);
    splits.push({
      n,
      distance: end - start,
      time: timed ? interpolate(clockD, clockT, end) - interpolate(clockD, clockT, start) : null,
      eleDiff: hasEle ? interpolate(profD, profE, end) - interpolate(profD, profE, start) : null,
    });
  }
  let minEle = Infinity;
  let maxEle = -Infinity;
  for (const e of profE) {
    minEle = Math.min(minEle, e);
    maxEle = Math.max(maxEle, e);
  }
  return {
    points: pointCount(track),
    segments: track.length,
    distance,
    gain: hasEle ? gain : null,
    loss: hasEle ? loss : null,
    minEle: hasEle ? minEle : null,
    maxEle: hasEle ? maxEle : null,
    totalTime,
    movingTime: timed ? movingTime : null,
    // le medie usano solo la strada coperta da orari
    avgSpeed: totalTime ? timedDist / totalTime : null,
    movingSpeed: movingTime > 0 ? movingDist / movingTime : null,
    maxSpeed: timed ? maxSpeed || null : null,
    splits,
    profile,
  };
}

/** Toglie i primi e gli ultimi `meters` di percorso (per non mostrare dove si parte e dove si arriva). */
export function trimEnds(track: Track, meters: number): Track {
  if (meters <= 0) return track;
  const dist = cumulative(track);
  const end = length(track) - meters;
  return track.map((seg, s) => seg.filter((_, i) => dist[s][i] >= meters && dist[s][i] <= end)).filter((seg) => seg.length > 0);
}

/** Distanza (metri) di p dal tratto a–b, in un piano locale centrato in a. */
function offset(p: GeoPoint, a: GeoPoint, b: GeoPoint): number {
  const k = Math.cos(a.lat * RAD);
  const x = (q: GeoPoint) => (((q.lon - a.lon + 540) % 360) - 180) * RAD * R * k;
  const y = (q: GeoPoint) => (q.lat - a.lat) * RAD * R;
  const bx = x(b);
  const by = y(b);
  const px = x(p);
  const py = y(p);
  const len = bx * bx + by * by;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len));
  return Math.hypot(px - t * bx, py - t * by);
}

/** Douglas-Peucker senza ricorsione: tiene gli estremi e i punti che si scostano più della tolleranza (metri). */
export function simplify(seg: readonly GeoPoint[], tolerance: number): GeoPoint[] {
  if (tolerance <= 0 || seg.length < 3) return [...seg];
  const keep = new Uint8Array(seg.length);
  keep[0] = keep[seg.length - 1] = 1;
  const stack: [number, number][] = [[0, seg.length - 1]];
  while (stack.length > 0) {
    const [from, to] = stack.pop()!;
    let far = -1;
    let max = tolerance;
    for (let i = from + 1; i < to; i++) {
      const d = offset(seg[i], seg[from], seg[to]);
      if (d > max) {
        max = d;
        far = i;
      }
    }
    if (far < 0) continue;
    keep[far] = 1;
    stack.push([from, far], [far, to]);
  }
  return seg.filter((_, i) => keep[i] === 1);
}

/** Traccia da scaricare: prima il taglio, poi la riduzione dei punti, infine gli orari se vanno tolti. */
export function prepareExport(track: Track, opts: { trim: number; tolerance: number; noTimes: boolean }): Track {
  return trimEnds(track, opts.trim).map((seg) => {
    const kept = simplify(seg, opts.tolerance);
    return opts.noTimes ? kept.map(({ time: _time, ...p }) => p) : kept;
  });
}

/** Al massimo circa `max` elementi presi a passo costante, sempre con il primo e l'ultimo. */
function sample<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const step = (items.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => items[Math.round(i * step)]);
}

const f1 = (n: number) => n.toFixed(1);

/** Percorsi SVG di più tracce sovrapposte, con la stessa scala presa dalla prima (proiezione equirettangolare). */
export function trackPaths(tracks: readonly Track[], width: number, height: number, pad = 12): string[] {
  const all = tracks[0]?.flat() ?? [];
  if (all.length === 0) return tracks.map(() => '');
  const lon0 = all[0].lon;
  const lat0 = all[0].lat;
  const k = Math.cos(lat0 * RAD);
  // differenze rispetto al primo punto: così l'antimeridiano non spezza il disegno
  const x = (p: GeoPoint) => (((p.lon - lon0 + 540) % 360) - 180) * k;
  const y = (p: GeoPoint) => lat0 - p.lat;
  let [minX, maxX, minY, maxY] = [0, 0, 0, 0];
  for (const p of all) {
    minX = Math.min(minX, x(p));
    maxX = Math.max(maxX, x(p));
    minY = Math.min(minY, y(p));
    maxY = Math.max(maxY, y(p));
  }
  const scale = Math.min((width - 2 * pad) / (maxX - minX || 1e-9), (height - 2 * pad) / (maxY - minY || 1e-9));
  const dx = (width - (maxX - minX) * scale) / 2 - minX * scale;
  const dy = (height - (maxY - minY) * scale) / 2 - minY * scale;
  return tracks.map((track) => {
    const total = pointCount(track);
    return track
      .map((seg) => sample(seg, Math.max(2, Math.ceil((2000 * seg.length) / total))).map((p, i) => `${i === 0 ? 'M' : 'L'}${f1(x(p) * scale + dx)} ${f1(y(p) * scale + dy)}`).join(''))
      .join('');
  });
}

/** Profilo altimetrico: linea e area chiusa sul fondo. */
export function profilePaths(profile: readonly Sample[], width: number, height: number): { line: string; area: string } {
  if (profile.length < 2) return { line: '', area: '' };
  const points = sample(profile, 600);
  const total = points[points.length - 1].d - points[0].d || 1;
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    min = Math.min(min, p.ele);
    max = Math.max(max, p.ele);
  }
  // una pianura con pochi metri di rumore non deve sembrare una montagna
  const span = Math.max(max - min, 20);
  const x = (d: number) => f1(((d - points[0].d) / total) * width);
  const y = (e: number) => f1(height - 4 - ((e - min) / span) * (height - 8));
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.d)} ${y(p.ele)}`).join('');
  return { line, area: `${line}L${width} ${height}L0 ${height}Z` };
}

/** Secondi come h:mm:ss (o m:ss sotto l'ora). */
export function formatDuration(total: number): string {
  const s = Math.round(total);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}
