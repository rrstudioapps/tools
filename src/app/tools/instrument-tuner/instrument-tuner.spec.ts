// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  A4_DEFAULT, TUNINGS, analyzeFrequency, bufferSize, centsBetween, clampA4, detectPitch, freqToMidi, median, midiToFreq,
  noteName, pushReading, searchRange,
} from './instrument-tuner';

/** Segnale sintetico: somma di armoniche [numero, ampiezza] della fondamentale. */
function wave(freq: number, sampleRate: number, size: number, harmonics: [number, number][] = [[1, 0.5]]): Float32Array {
  const out = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    for (const [h, a] of harmonics) out[i] += a * Math.sin((2 * Math.PI * freq * h * i) / sampleRate + h);
  }
  return out;
}

const cents = (got: number, want: number) => Math.abs(centsBetween(got, want));

describe('note e frequenze', () => {
  it('usa il temperamento equabile con La4 = 440 (valori standard)', () => {
    expect(midiToFreq(69)).toBe(440);
    expect(midiToFreq(40)).toBeCloseTo(82.4069, 3); // E2
    expect(midiToFreq(64)).toBeCloseTo(329.6276, 3); // E4
    expect(midiToFreq(28)).toBeCloseTo(41.2034, 3); // E1
    expect(midiToFreq(60)).toBeCloseTo(261.6256, 3); // C4
    expect(midiToFreq(69, 432)).toBe(432);
    expect(freqToMidi(880)).toBeCloseTo(81, 10);
  });

  it('nomina le note nelle due lingue', () => {
    expect(noteName(69, 'it')).toBe('La4');
    expect(noteName(69, 'en')).toBe('A4');
    expect(noteName(60, 'it')).toBe('Do4');
    expect(noteName(59, 'en')).toBe('B3');
    expect(noteName(61, 'en')).toBe('C♯4');
  });

  it('limita il La di riferimento', () => {
    expect(clampA4(400)).toBe(415);
    expect(clampA4(500)).toBe(466);
    expect(clampA4(432.4)).toBe(432);
    expect(clampA4(Number.NaN)).toBe(A4_DEFAULT);
  });

  it('ha le accordature standard', () => {
    const names = (k: keyof typeof TUNINGS) => TUNINGS[k].map((m) => noteName(m, 'en')).join(' ');
    expect(names('guitar')).toBe('E2 A2 D3 G3 B3 E4');
    expect(names('bass')).toBe('E1 A1 D2 G2');
    expect(names('ukulele')).toBe('G4 C4 E4 A4');
    expect(names('violin')).toBe('G3 D4 A4 E5');
  });
});

describe('analyzeFrequency', () => {
  it('in cromatico prende il semitono più vicino', () => {
    const r = analyzeFrequency(445, 'chromatic', 440);
    expect(noteName(r.midi, 'en')).toBe('A4');
    expect(r.cents).toBeCloseTo(19.56, 1);
    expect(r.state).toBe('sharp');
  });

  it('con uno strumento prende la corda più vicina, o quella scelta', () => {
    expect(analyzeFrequency(100, 'guitar', 440).midi).toBe(45); // fra E2 e A2, più vicino ad A2
    const locked = analyzeFrequency(110, 'guitar', 440, 40);
    expect(locked.midi).toBe(40);
    expect(locked.cents).toBeCloseTo(500, 0);
    // una corda di un altro strumento non vale
    expect(analyzeFrequency(110, 'guitar', 440, 28).midi).toBe(45);
  });

  it('considera intonato uno scarto piccolo', () => {
    expect(analyzeFrequency(440.5, 'violin', 440).state).toBe('ok');
    expect(analyzeFrequency(437, 'violin', 440).state).toBe('flat');
    expect(analyzeFrequency(442, 'chromatic', 442).cents).toBeCloseTo(0, 10);
  });
});

describe('detectPitch', () => {
  it('riconosce una sinusoide con errore sotto 1 cent', () => {
    for (const rate of [44100, 48000]) {
      for (const f of [41.2034, 82.4069, 110, 261.6256, 440, 659.2551, 1318.51]) {
        const got = detectPitch(wave(f, rate, 8192), rate);
        expect(got, `${f} a ${rate}`).not.toBeNull();
        expect(cents(got!.freq, f), `${f} a ${rate}`).toBeLessThan(1);
        expect(got!.clarity).toBeGreaterThan(0.95);
      }
    }
  });

  it('trova la fondamentale anche se le armoniche sono più forti o la fondamentale manca', () => {
    const strong = detectPitch(wave(110, 48000, 4096, [[1, 0.2], [2, 0.5], [3, 0.3]]), 48000);
    expect(cents(strong!.freq, 110)).toBeLessThan(2);
    const missing = detectPitch(wave(110, 48000, 4096, [[2, 0.4], [3, 0.3], [4, 0.2]]), 48000);
    expect(cents(missing!.freq, 110)).toBeLessThan(2);
  });

  it('scarta silenzio, rumore, fuori intervallo e buffer troppo corti', () => {
    expect(detectPitch(new Float32Array(4096), 48000)).toBeNull();
    expect(detectPitch(wave(440, 48000, 4096, [[1, 0.001]]), 48000)).toBeNull();
    let seed = 1;
    const noise = Float32Array.from({ length: 4096 }, () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    });
    expect(detectPitch(noise, 48000)).toBeNull();
    expect(detectPitch(wave(50, 48000, 4096), 48000, 200, 1000)).toBeNull();
    expect(detectPitch(new Float32Array(4), 48000)).toBeNull();
  });

  it('copre le corde di ogni strumento con il buffer scelto', () => {
    for (const [name, strings] of Object.entries(TUNINGS)) {
      const range = searchRange(name as keyof typeof TUNINGS, 440);
      const size = bufferSize(48000, range.min);
      for (const m of strings) {
        const f = midiToFreq(m);
        const got = detectPitch(wave(f, 48000, size), 48000, range.min, range.max);
        expect(got && cents(got.freq, f), `${name} ${m}`).toBeLessThan(1);
      }
    }
  });
});

describe('livellamento', () => {
  it('usa la mediana', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  it('tiene le ultime letture e riparte se la nota cambia', () => {
    let h: number[] = [];
    for (const f of [110, 110.1, 109.9, 110, 110.2, 110.3]) h = pushReading(h, f);
    expect(h).toEqual([110.1, 109.9, 110, 110.2, 110.3]);
    expect(pushReading(h, 146.8)).toEqual([146.8]);
  });
});
