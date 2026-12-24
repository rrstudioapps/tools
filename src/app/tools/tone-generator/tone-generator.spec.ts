// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_HZ, MIN_HZ, SAMPLE_RATE, hzToSlider, loopableNoise, nearestNote, noiseSamples, sliderToHz, sweepHz, synthNoise,
  synthTone, validHz, validSeconds, waveSample, type Noise,
} from './tone-generator';

/** Generatore ripetibile (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Potenza media a una frequenza (Goertzel su blocchi), mediata su alcune frequenze dell'ottava. */
function bandPower(x: Float32Array, center: number): number {
  const block = 4096;
  let total = 0;
  for (const f of [0.8, 0.9, 1, 1.1, 1.25]) {
    const coeff = 2 * Math.cos((2 * Math.PI * center * f) / SAMPLE_RATE);
    for (let start = 0; start + block <= x.length; start += block) {
      let s1 = 0;
      let s2 = 0;
      for (let i = 0; i < block; i++) {
        const s = x[start + i] + coeff * s1 - s2;
        s2 = s1;
        s1 = s;
      }
      total += s1 * s1 + s2 * s2 - coeff * s1 * s2;
    }
  }
  return total;
}

/** Pendenza in dB per ottava (densità spettrale) fra 250 Hz e 4 kHz, quattro ottave. */
function slope(kind: Noise): number {
  const x = noiseSamples(kind, 1 << 19, seeded(7));
  return (10 * Math.log10(bandPower(x, 4000) / bandPower(x, 250))) / 4;
}

describe('limiti e cursore', () => {
  it('frequenze e durate ammesse', () => {
    expect(validHz(MIN_HZ)).toBe(true);
    expect(validHz(MAX_HZ)).toBe(true);
    expect(validHz(19.9)).toBe(false);
    expect(validHz(20_001)).toBe(false);
    expect(validHz(null)).toBe(false);
    expect(validSeconds(0.5)).toBe(false);
    expect(validSeconds(60)).toBe(true);
  });
  it('il cursore è logaritmico e va da un estremo all\'altro', () => {
    expect(sliderToHz(0)).toBe(20);
    expect(sliderToHz(1000)).toBe(20_000);
    expect(sliderToHz(500)).toBe(632);
    expect(hzToSlider(20)).toBe(0);
    expect(hzToSlider(20_000)).toBe(1000);
  });
});

describe('note (La4 = 440 Hz)', () => {
  it('valori della scala temperata', () => {
    expect(nearestNote(440, 'en')).toEqual({ name: 'A4', cents: 0 });
    expect(nearestNote(261.626, 'it')).toEqual({ name: 'Do4', cents: 0 });
    expect(nearestNote(27.5, 'en')).toEqual({ name: 'A0', cents: 0 });
    expect(nearestNote(4186.01, 'en')).toEqual({ name: 'C8', cents: 0 });
    expect(nearestNote(432, 'en')).toEqual({ name: 'A4', cents: -32 });
  });
});

describe('forme d\'onda', () => {
  it('fasi notevoli come in Web Audio', () => {
    expect(waveSample('sine', 0.25, 0.001)).toBeCloseTo(1, 10);
    expect(waveSample('triangle', 0, 0.001)).toBe(0);
    expect(waveSample('triangle', 0.25, 0.001)).toBe(1);
    expect(waveSample('triangle', 0.75, 0.001)).toBe(-1);
    expect(waveSample('square', 0.25, 0.001)).toBe(1);
    expect(waveSample('square', 0.75, 0.001)).toBe(-1);
    expect(waveSample('sawtooth', 0.25, 0.001)).toBeCloseTo(0.5, 10);
    expect(waveSample('sawtooth', 0.75, 0.001)).toBeCloseTo(-0.5, 10);
  });
  it('1000 Hz per un secondo: 1000 salite per lo zero, ampiezza e dissolvenza', () => {
    const x = synthTone('sine', () => 1000, 1, 0.5);
    expect(x).toHaveLength(SAMPLE_RATE);
    let rising = 0;
    for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) rising++;
    expect(rising).toBeGreaterThanOrEqual(999);
    expect(rising).toBeLessThanOrEqual(1000);
    expect(Math.max(...x)).toBeCloseTo(0.5, 2);
    expect(x[0]).toBe(0);
    expect(Math.abs(x[x.length - 1])).toBe(0);
  });
  it('spazzata logaritmica e lineare', () => {
    const log = { from: 100, to: 10_000, seconds: 10, curve: 'log' as const };
    expect(sweepHz(log, 0)).toBe(100);
    expect(sweepHz(log, 5)).toBeCloseTo(1000, 6);
    expect(sweepHz(log, 99)).toBeCloseTo(10_000, 6);
    expect(sweepHz({ ...log, curve: 'linear' }, 5)).toBe(5050);
    expect(sweepHz({ ...log, from: 10_000, to: 100 }, 5)).toBeCloseTo(1000, 6);
  });
});

describe('rumore', () => {
  it('picco normalizzato e durata', () => {
    for (const kind of ['white', 'pink', 'brown'] as const) {
      const x = noiseSamples(kind, 10_000, seeded(1));
      expect(Math.max(...x.map(Math.abs))).toBeCloseTo(1, 6);
    }
    const w = synthNoise('white', 2, 0.1, SAMPLE_RATE, seeded(2));
    expect(w).toHaveLength(2 * SAMPLE_RATE);
    expect(Math.max(...w.map(Math.abs))).toBeLessThanOrEqual(0.1 + 1e-6);
  });
  it('pendenze spettrali: bianco 0, rosa -3, marrone -6 dB per ottava', () => {
    expect(Math.abs(slope('white'))).toBeLessThan(0.5);
    expect(Math.abs(slope('pink') + 3)).toBeLessThan(0.6);
    expect(Math.abs(slope('brown') + 6)).toBeLessThan(0.8);
  });
  it('il ciclo si chiude senza salti nel rumore marrone', () => {
    const x = loopableNoise('brown', 44_100, 2205, seeded(3));
    let step = 0;
    for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
    expect(x).toHaveLength(44_100);
    expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThanOrEqual(step);
  });
});
