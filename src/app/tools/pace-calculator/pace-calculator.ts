// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Ritmo di corsa, tempo, distanza e velocità. Le distanze sono interi in MILLIMETRI (1 km = 1.000.000 mm,
 * 1 miglio = 1.609.344 mm esatti) e i tempi in SECONDI interi: i conti sono in aritmetica intera, senza errori di
 * virgola mobile. Arrotondamenti dichiarati: ritmo e tempo al secondo ("mezzo in su"), distanza ricavata al millimetro
 * (mostrata a due decimali), velocità a due decimali. L'unica stima è quella di Riegel, che usa una potenza.
 */

export const MM_PER_KM = 1_000_000;
export const MM_PER_MI = 1_609_344;
/** Distanza massima ammessa: 10.000 miglia (tiene i prodotti intermedi sotto 2^53). */
export const MAX_DISTANCE_MM = 10_000 * MM_PER_MI;
/** Tempo massimo ammesso: 999:59:59. */
export const MAX_TIME_SEC = 999 * 3600 + 59 * 60 + 59;
/** Ritmo massimo ammesso: 99:59 per unità. */
export const MAX_PACE_SEC = 99 * 60 + 59;
/** Esponente della formula di Riegel. */
export const RIEGEL_EXPONENT = 1.06;
/** Numero massimo di righe della tabella dei passaggi. */
export const MAX_SPLITS = 100;

export type Unit = 'km' | 'mi';
/** Quali due valori si conoscono: il terzo si calcola. */
export type Mode = 'distance-time' | 'distance-pace' | 'time-pace';
export type PresetId = '5k' | '10k' | 'half' | 'marathon' | 'custom';

export const PRESET_MM: Record<Exclude<PresetId, 'custom'>, number> = {
  '5k': 5 * MM_PER_KM,
  '10k': 10 * MM_PER_KM,
  half: 21_097_500,
  marathon: 42_195_000,
};

export function unitMm(unit: Unit): number {
  return unit === 'km' ? MM_PER_KM : MM_PER_MI;
}

/** Divisione intera arrotondata "mezzo in su" (solo numeri non negativi). */
export function roundDiv(n: number, d: number): number {
  return Math.floor((2 * n + d) / (2 * d));
}

// ---- Lettura e formattazione ----

/** Tempo digitato → secondi: "h:mm:ss" (minuti e secondi sotto 60) o "m:ss" (minuti anche oltre 59). null se non valido. */
export function parseTime(input: string): number | null {
  const m = /^(?:(\d{1,3}):)?(\d{1,5}):(\d{1,2})$/.exec(input.trim());
  if (!m) return null;
  const h = m[1] === undefined ? 0 : Number(m[1]);
  const min = Number(m[2]);
  const s = Number(m[3]);
  if (s > 59 || (m[1] !== undefined && min > 59)) return null;
  const total = h * 3600 + min * 60 + s;
  return total <= MAX_TIME_SEC ? total : null;
}

/** Ritmo digitato ("5:30" = 5 minuti e 30 secondi per unità) → secondi; null se non valido. */
export function parsePace(input: string): number | null {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(input.trim());
  if (!m) return null;
  const s = Number(m[2]);
  return s > 59 ? null : Number(m[1]) * 60 + s;
}

/**
 * Distanza digitata nell'unità scelta ("10", "21,1", "21.0975") → millimetri. Al massimo 3 decimali oltre i quali
 * si arrotonda; null se non valida o oltre il massimo.
 */
export function parseDistance(input: string, unit: Unit): number | null {
  const m = /^(\d+)(?:[.,](\d+))?$/.exec(input.trim());
  if (!m) return null;
  const frac = m[2] ?? '';
  const thousandths = Number(m[1]) * 1000 + Number((frac + '000').slice(0, 3)) + (frac.length > 3 && frac.charCodeAt(3) >= 53 ? 1 : 0);
  const mm = roundDiv(thousandths * unitMm(unit), 1000);
  return Number.isSafeInteger(mm) && mm <= MAX_DISTANCE_MM ? mm : null;
}

/** Secondi → "h:mm:ss" (le ore possono superare 24: 108000 → "30:00:00"). */
export function formatTime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}:${String(m).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

/** Secondi per unità → "m:ss" (i minuti possono superare 59). */
export function formatPace(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** Millimetri → numero di unità arrotondato a due decimali, come centesimi interi. */
export function distanceHundredths(mm: number, unit: Unit): number {
  return roundDiv(mm * 100, unitMm(unit));
}

// ---- Calcolo ----

export interface Run {
  distanceMm: number;
  timeSec: number;
  /** Ritmo in secondi per chilometro e per miglio (arrotondati al secondo). */
  paceKm: number;
  paceMi: number;
  /** Velocità in centesimi di km/h e di miglia/h (arrotondate a due decimali). */
  kmh100: number;
  mph100: number;
}

export type RunError = 'distance-zero' | 'time-zero' | 'pace-zero' | 'range';
export type RunResult = { ok: true; value: Run } | { ok: false; error: RunError };

/**
 * Se il ritmo è il dato di partenza (`given`), ritmi e velocità si ricavano da quello: ripartendo dal tempo arrotondato
 * al secondo, su distanze brevi si leggerebbe un ritmo diverso da quello digitato (100 m a 5:03 → 5:00).
 */
function build(distanceMm: number, timeSec: number, given?: { sec: number; unitMm: number }): RunResult {
  if (distanceMm <= 0 || distanceMm > MAX_DISTANCE_MM || timeSec <= 0 || timeSec > MAX_TIME_SEC) return { ok: false, error: 'range' };
  // coppia (secondi, millimetri) da cui si ricavano ritmi e velocità
  const [sec, mm] = given ? [given.sec, given.unitMm] : [timeSec, distanceMm];
  const paceKm = roundDiv(sec * MM_PER_KM, mm);
  const paceMi = roundDiv(sec * MM_PER_MI, mm);
  if (paceKm <= 0 || paceKm > MAX_PACE_SEC * 1000 || paceMi <= 0) return { ok: false, error: 'range' };
  return {
    ok: true,
    value: {
      distanceMm,
      timeSec,
      paceKm,
      paceMi,
      kmh100: roundDiv(mm * 360_000, sec * MM_PER_KM),
      mph100: roundDiv(mm * 360_000, sec * MM_PER_MI),
    },
  };
}

/**
 * Dati due valori ricava il terzo, poi tutto il resto (ritmi, velocità) dalla coppia distanza-tempo finale.
 * `a` e `b` seguono l'ordine del nome del modo (distance-pace: a = distanza in mm, b = ritmo in secondi per `unit`).
 * Errori: distanza, tempo o ritmo uguali a zero (divisione per zero), risultati fuori dai limiti.
 */
export function computeRun(mode: Mode, unit: Unit, a: number, b: number): RunResult {
  const u = unitMm(unit);
  if (![a, b].every((n) => Number.isSafeInteger(n) && n >= 0)) return { ok: false, error: 'range' };
  switch (mode) {
    case 'distance-time':
      if (a === 0) return { ok: false, error: 'distance-zero' };
      if (b === 0) return { ok: false, error: 'time-zero' };
      return build(a, b);
    case 'distance-pace': {
      if (a === 0) return { ok: false, error: 'distance-zero' };
      if (b === 0) return { ok: false, error: 'pace-zero' };
      if (a > MAX_DISTANCE_MM || b > MAX_PACE_SEC) return { ok: false, error: 'range' };
      return build(a, roundDiv(b * a, u), { sec: b, unitMm: u });
    }
    case 'time-pace': {
      if (a === 0) return { ok: false, error: 'time-zero' };
      if (b === 0) return { ok: false, error: 'pace-zero' };
      if (a > MAX_TIME_SEC || b > MAX_PACE_SEC) return { ok: false, error: 'range' };
      return build(roundDiv(a * u, b), a, { sec: b, unitMm: u });
    }
  }
}

// ---- Passaggi ----

export interface Split {
  /** Distanza raggiunta in millimetri (multiplo dell'unità, tranne l'ultima riga se la distanza non è intera). */
  distanceMm: number;
  /** Tempo cumulato e tempo del singolo tratto, in secondi. */
  cumulative: number;
  split: number;
  /** Ultima riga parziale (meno di un'unità intera). */
  partial: boolean;
}

/**
 * Passaggi a ritmo uniforme ogni unità. Il tempo cumulato di ogni riga è calcolato dall'inizio (non sommando tratti
 * già arrotondati), quindi l'errore non si accumula e l'ultima riga coincide sempre col tempo totale.
 * Si mostrano al massimo `max` unità intere: oltre, `truncated` è vero e il tratto finale non compare.
 */
export function splits(run: Run, unit: Unit, max = MAX_SPLITS): { rows: Split[]; truncated: boolean } {
  const u = unitMm(unit);
  const full = Math.floor(run.distanceMm / u);
  const rows: Split[] = [];
  let prev = 0;
  for (let k = 1; k <= Math.min(full, max); k++) {
    const cumulative = k === full && run.distanceMm % u === 0 ? run.timeSec : roundDiv(k * run.timeSec * u, run.distanceMm);
    rows.push({ distanceMm: k * u, cumulative, split: cumulative - prev, partial: false });
    prev = cumulative;
  }
  const truncated = full > max;
  if (!truncated && run.distanceMm % u !== 0) {
    rows.push({ distanceMm: run.distanceMm, cumulative: run.timeSec, split: run.timeSec - prev, partial: true });
  }
  return { rows, truncated };
}

// ---- Stima su altre distanze (formula di Riegel) ----

export const RIEGEL_TARGETS_MM: readonly number[] = [
  MM_PER_MI, 5 * MM_PER_KM, 10 * MM_PER_KM, 15 * MM_PER_KM, PRESET_MM.half, PRESET_MM.marathon,
];

/** Tempo stimato su un'altra distanza: T2 = T1 × (D2 / D1)^1,06, arrotondato al secondo. È una stima, non una promessa. */
export function riegelTime(timeSec: number, distanceMm: number, targetMm: number): number {
  return Math.round(timeSec * Math.pow(targetMm / distanceMm, RIEGEL_EXPONENT));
}
