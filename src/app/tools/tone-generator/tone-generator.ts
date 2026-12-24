// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export const MIN_HZ = 20;
export const MAX_HZ = 20_000;
export const MIN_SECONDS = 1;
export const MAX_SECONDS = 60;
export const SAMPLE_RATE = 44_100;
/** Volume di partenza (percentuale del fondo scala): basso apposta. */
export const DEFAULT_VOLUME = 10;
/** Dissolvenza all'inizio e alla fine, per evitare «click». */
export const FADE_SECONDS = 0.01;

export const WAVEFORMS = ['sine', 'square', 'triangle', 'sawtooth'] as const;
export type Waveform = (typeof WAVEFORMS)[number];
export const NOISES = ['white', 'pink', 'brown'] as const;
export type Noise = (typeof NOISES)[number];
export type SweepCurve = 'log' | 'linear';

export interface Sweep {
  from: number;
  to: number;
  seconds: number;
  curve: SweepCurve;
}

export function validHz(v: number | null): v is number {
  return v !== null && v >= MIN_HZ && v <= MAX_HZ;
}

export function validSeconds(v: number | null): v is number {
  return v !== null && v >= MIN_SECONDS && v <= MAX_SECONDS;
}

/** Posizione 0..1000 del cursore → frequenza in scala logaritmica, con un decimale sotto i 100 Hz. */
export function sliderToHz(pos: number): number {
  const hz = MIN_HZ * (MAX_HZ / MIN_HZ) ** (pos / 1000);
  return hz < 100 ? Math.round(hz * 10) / 10 : Math.round(hz);
}

export function hzToSlider(hz: number): number {
  return Math.round((Math.log(hz / MIN_HZ) / Math.log(MAX_HZ / MIN_HZ)) * 1000);
}

const NOTE_NAMES = {
  it: ['Do', 'Do♯', 'Re', 'Re♯', 'Mi', 'Fa', 'Fa♯', 'Sol', 'Sol♯', 'La', 'La♯', 'Si'],
  en: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
};

/** Nota temperata più vicina (La4 = 440 Hz) e scarto in centesimi di semitono. */
export function nearestNote(hz: number, lang: 'it' | 'en'): { name: string; cents: number } {
  const exact = 69 + 12 * Math.log2(hz / 440);
  const midi = Math.round(exact);
  return { name: `${NOTE_NAMES[lang][((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`, cents: Math.round((exact - midi) * 100) || 0 };
}

/** Frequenza della spazzata all'istante `t` (secondi). */
export function sweepHz(s: Sweep, t: number): number {
  const k = Math.min(1, Math.max(0, t / s.seconds));
  return s.curve === 'log' ? s.from * (s.to / s.from) ** k : s.from + (s.to - s.from) * k;
}

/** Correzione PolyBLEP attorno a un salto della forma d'onda (riduce l'aliasing). */
function blep(phase: number, step: number): number {
  if (phase < step) {
    const x = phase / step;
    return x + x - x * x - 1;
  }
  if (phase > 1 - step) {
    const x = (phase - 1) / step;
    return x * x + x + x + 1;
  }
  return 0;
}

/**
 * Valore della forma d'onda alla fase `phase` (0..1), con le stesse convenzioni di Web Audio: tutte partono da zero
 * salendo (la quadra parte da +1). `step` è l'avanzamento di fase per campione.
 */
export function waveSample(wave: Waveform, phase: number, step: number): number {
  switch (wave) {
    case 'sine':
      return Math.sin(2 * Math.PI * phase);
    case 'triangle':
      return phase < 0.25 ? 4 * phase : phase < 0.75 ? 2 - 4 * phase : 4 * phase - 4;
    case 'square':
      return (phase < 0.5 ? 1 : -1) + blep(phase, step) - blep((phase + 0.5) % 1, step);
    case 'sawtooth': {
      const p = (phase + 0.5) % 1;
      return 2 * p - 1 - blep(p, step);
    }
  }
}

function fade(samples: Float32Array, sampleRate: number): Float32Array {
  const n = Math.min(Math.round(FADE_SECONDS * sampleRate), Math.floor(samples.length / 2));
  for (let i = 0; i < n; i++) {
    samples[i] *= i / n;
    samples[samples.length - 1 - i] *= i / n;
  }
  return samples;
}

/** Campioni di un'oscillazione a frequenza variabile (`hz` in funzione del tempo), ampiezza `amp` (0..1). */
export function synthTone(wave: Waveform, hz: (t: number) => number, seconds: number, amp: number, sampleRate = SAMPLE_RATE): Float32Array {
  const out = new Float32Array(Math.round(seconds * sampleRate));
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const step = hz(i / sampleRate) / sampleRate;
    out[i] = amp * Math.max(-1, Math.min(1, waveSample(wave, phase, step)));
    phase = (phase + step) % 1;
  }
  return fade(out, sampleRate);
}

/**
 * Rumore normalizzato con picco 1. Bianco: uniforme; rosa: filtro di Paul Kellet (-3 dB per ottava);
 * marrone: integratore con perdita (-6 dB per ottava).
 */
export function noiseSamples(kind: Noise, length: number, random: () => number = Math.random): Float32Array {
  const out = new Float32Array(length);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, brown = 0;
  for (let i = 0; i < length; i++) {
    const w = random() * 2 - 1;
    if (kind === 'white') out[i] = w;
    else if (kind === 'pink') {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      out[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
    } else {
      // perdita piccola: il taglio sta intorno ai 14 Hz, sotto la banda udibile
      brown = 0.998 * brown + w * 0.02;
      out[i] = brown;
    }
  }
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  if (peak > 0) for (let i = 0; i < length; i++) out[i] /= peak;
  return out;
}

/** Rumore da ripetere senza stacco: la coda in più viene incrociata con l'inizio. */
export function loopableNoise(kind: Noise, length: number, overlap: number, random: () => number = Math.random): Float32Array {
  const raw = noiseSamples(kind, length + overlap, random);
  const out = raw.slice(0, length);
  for (let i = 0; i < overlap; i++) {
    const k = ((i / overlap) * Math.PI) / 2;
    out[i] = Math.max(-1, Math.min(1, raw[i] * Math.sin(k) + raw[length + i] * Math.cos(k)));
  }
  return out;
}

/** Rumore di durata finita per il file WAV. */
export function synthNoise(kind: Noise, seconds: number, amp: number, sampleRate = SAMPLE_RATE, random: () => number = Math.random): Float32Array {
  const out = noiseSamples(kind, Math.round(seconds * sampleRate), random);
  for (let i = 0; i < out.length; i++) out[i] *= amp;
  return fade(out, sampleRate);
}
