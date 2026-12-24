// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Accordatore: rilevamento dell'altezza (algoritmo YIN) e calcolo di note, scarti e accordature. */

export const A4_MIN = 415;
export const A4_MAX = 466;
export const A4_DEFAULT = 440;
/** Scarto (in cent) entro cui la nota si considera intonata. */
export const IN_TUNE_CENTS = 5;
/** Note selezionabili nel tono di riferimento cromatico (MIDI): da Do2 a Si5. */
export const TONE_MIN_MIDI = 36;
export const TONE_MAX_MIDI = 83;

export const INSTRUMENTS = ['chromatic', 'guitar', 'bass', 'ukulele', 'violin'] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

/** Corde in numeri MIDI, dalla più alta in posizione (vicina al viso) a quella più lontana. */
export const TUNINGS: Record<Exclude<Instrument, 'chromatic'>, readonly number[]> = {
  guitar: [40, 45, 50, 55, 59, 64], // E2 A2 D3 G3 B3 E4
  bass: [28, 33, 38, 43], // E1 A1 D2 G2
  ukulele: [67, 60, 64, 69], // G4 C4 E4 A4 (accordatura con il Sol alto)
  violin: [55, 62, 69, 76], // G3 D4 A4 E5
};

const NAMES = {
  it: ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'],
  en: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
} as const;

/** Nome della nota con ottava in notazione scientifica (La4 = 440 Hz). */
export function noteName(midi: number, lang: 'it' | 'en'): string {
  return `${NAMES[lang][((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}

export function midiToFreq(midi: number, a4 = A4_DEFAULT): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

/** Numero MIDI (anche frazionario) di una frequenza. */
export function freqToMidi(freq: number, a4 = A4_DEFAULT): number {
  return 69 + 12 * Math.log2(freq / a4);
}

export function centsBetween(freq: number, target: number): number {
  return 1200 * Math.log2(freq / target);
}

export function clampA4(n: number): number {
  return Number.isFinite(n) ? Math.min(A4_MAX, Math.max(A4_MIN, Math.round(n))) : A4_DEFAULT;
}

export interface Reading {
  freq: number;
  /** Nota di riferimento (la più vicina, o la corda). */
  midi: number;
  target: number;
  cents: number;
  state: 'flat' | 'ok' | 'sharp';
}

/**
 * Confronta la frequenza letta con la nota di riferimento: la corda scelta, altrimenti la corda più vicina
 * dello strumento, oppure (cromatico) il semitono più vicino.
 */
export function analyzeFrequency(freq: number, instrument: Instrument, a4: number, locked: number | null = null): Reading {
  const exact = freqToMidi(freq, a4);
  let midi: number;
  if (instrument === 'chromatic') midi = Math.round(exact);
  else if (locked !== null && TUNINGS[instrument].includes(locked)) midi = locked;
  else midi = TUNINGS[instrument].reduce((best, m) => (Math.abs(m - exact) < Math.abs(best - exact) ? m : best));
  const target = midiToFreq(midi, a4);
  const cents = centsBetween(freq, target);
  const state = Math.abs(cents) <= IN_TUNE_CENTS ? 'ok' : cents < 0 ? 'flat' : 'sharp';
  return { freq, midi, target, cents, state };
}

/** Intervallo di frequenze in cui cercare, secondo lo strumento (con margine per corde molto scordate). */
export function searchRange(instrument: Instrument, a4: number): { min: number; max: number } {
  if (instrument === 'chromatic') return { min: 27, max: 2100 };
  const t = TUNINGS[instrument];
  return { min: midiToFreq(Math.min(...t) - 5, a4), max: midiToFreq(Math.max(...t) + 7, a4) };
}

/** Campioni da analizzare (potenza di 2): almeno due periodi e mezzo della nota più grave. */
export function bufferSize(sampleRate: number, minFreq: number): number {
  const need = (2.5 * sampleRate) / minFreq;
  let n = 2048;
  while (n < need && n < 32768) n *= 2;
  return n;
}

export interface Pitch {
  freq: number;
  /** 1 = perfettamente periodico. */
  clarity: number;
}

/** Sotto questo valore efficace il segnale è considerato silenzio. */
const MIN_RMS = 0.005;
const THRESHOLD = 0.15;

/**
 * YIN (de Cheveigné e Kawahara, 2002): funzione differenza, normalizzazione cumulativa, prima valle sotto soglia e
 * interpolazione parabolica. `null` se c'è silenzio, se il segnale non è periodico o è fuori intervallo.
 */
export function detectPitch(samples: Float32Array, sampleRate: number, minFreq = 27, maxFreq = 2100): Pitch | null {
  const n = samples.length;
  const tauMax = Math.min(Math.ceil(sampleRate / minFreq) + 1, Math.floor(n / 2));
  const tauMin = Math.max(2, Math.floor(sampleRate / maxFreq));
  if (tauMax <= tauMin + 1) return null;
  let power = 0;
  for (let i = 0; i < n; i++) power += samples[i] * samples[i];
  if (Math.sqrt(power / n) < MIN_RMS) return null;

  const win = n - tauMax;
  const d = new Float64Array(tauMax + 1);
  d[0] = 1;
  let sum = 0;
  let found = -1;
  for (let tau = 1; tau <= tauMax; tau++) {
    let diff = 0;
    for (let i = 0; i < win; i++) {
      const x = samples[i] - samples[i + tau];
      diff += x * x;
    }
    sum += diff;
    d[tau] = sum > 0 ? (diff * tau) / sum : 1;
    // prima valle sotto soglia: ci si ferma appena il valore ricomincia a salire
    if (tau > tauMin && d[tau - 1] < THRESHOLD && d[tau] >= d[tau - 1]) {
      found = tau - 1;
      break;
    }
  }
  if (found < tauMin) return null;
  const a = d[found - 1];
  const b = d[found];
  const c = d[found + 1];
  const den = a - 2 * b + c;
  const shift = den > 0 ? (a - c) / (2 * den) : 0;
  const freq = sampleRate / (found + shift);
  if (freq < minFreq || freq > maxFreq) return null;
  return { freq, clarity: Math.min(1, Math.max(0, 1 - b)) };
}

/** Mediana delle ultime letture: scarta i salti isolati. */
export function median(values: readonly number[]): number {
  const s = [...values].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Aggiunge una lettura alla serie recente. Se la nuova si scosta di oltre mezzo semitono dalla mediana,
 * la nota è cambiata: la serie riparte, per non trascinare quella vecchia.
 */
export function pushReading(history: readonly number[], freq: number, size = 5): number[] {
  if (history.length && Math.abs(centsBetween(freq, median(history))) > 50) return [freq];
  return [...history, freq].slice(-size);
}
