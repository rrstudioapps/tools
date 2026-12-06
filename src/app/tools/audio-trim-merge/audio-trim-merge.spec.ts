// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  applyFade, computePeaks, convertChannels, durationOf, encodeWav, formatTime, interleave, mergeClips,
  normalizePeak, parseTime, peakLevel, readWavSampleRate, resampleLinear, sliceChannels, toInt16, trimRange, wavSize,
} from './audio-trim-merge';

const f = (...v: number[]) => Float32Array.from(v);

describe('parseTime / formatTime', () => {
  it('accetta secondi, virgola e m:ss', () => {
    expect(parseTime('83.5')).toBe(83.5);
    expect(parseTime('1,5')).toBe(1.5);
    expect(parseTime(' 1:23 ')).toBe(83);
    expect(parseTime('1:23.5')).toBe(83.5);
    expect(parseTime('1:02:03')).toBe(3723);
    expect(parseTime('0')).toBe(0);
  });
  it('rifiuta valori non validi', () => {
    for (const bad of ['', 'abc', '-1', '1:75', '1::2', '1:2:3:4', '1.', '.5']) expect(parseTime(bad)).toBeNull();
  });
  it('formatTime', () => {
    expect(formatTime(0)).toBe('0:00.00');
    expect(formatTime(83.5)).toBe('1:23.50');
    expect(formatTime(3723.25)).toBe('1:02:03.25');
    expect(formatTime(-4)).toBe('0:00.00');
  });
});

describe('trimRange', () => {
  it('converte i secondi in campioni', () => {
    expect(trimRange(1000, 10000, 1, 2.5)).toEqual({ from: 1000, to: 2500 });
  });
  it('porta la fine alla durata', () => {
    expect(trimRange(1000, 5000, 4, 99)).toEqual({ from: 4000, to: 5000 });
  });
  it('rifiuta intervalli vuoti, invertiti, negativi o oltre la fine', () => {
    expect(trimRange(1000, 5000, 2, 2)).toBeNull();
    expect(trimRange(1000, 5000, 3, 2)).toBeNull();
    expect(trimRange(1000, 5000, -1, 2)).toBeNull();
    expect(trimRange(1000, 5000, 5, 6)).toBeNull();
    expect(trimRange(1000, 5000, NaN, 6)).toBeNull();
  });
  it('sliceChannels copia senza condividere la memoria', () => {
    const src = [f(1, 2, 3, 4), f(5, 6, 7, 8)];
    const out = sliceChannels(src, 1, 3);
    expect(Array.from(out[0])).toEqual([2, 3]);
    expect(Array.from(out[1])).toEqual([6, 7]);
    out[0][0] = 99;
    expect(src[0][1]).toBe(2);
  });
});

describe('resampleLinear', () => {
  it('stessa frequenza: copia identica', () => {
    const a = f(0, 1, 2);
    const b = resampleLinear(a, 100, 100);
    expect(Array.from(b)).toEqual([0, 1, 2]);
    expect(b).not.toBe(a);
  });
  it('raddoppio: interpola i valori intermedi', () => {
    const out = resampleLinear(f(0, 1, 2, 3), 100, 200);
    expect(out.length).toBe(8);
    expect(Array.from(out.slice(0, 5))).toEqual([0, 0.5, 1, 1.5, 2]);
    expect(out[7]).toBe(3); // oltre l'ultimo campione si tiene l'ultimo valore
  });
  it('dimezzamento: lunghezza dimezzata', () => {
    const out = resampleLinear(f(0, 1, 2, 3, 4, 5, 6, 7), 200, 100);
    expect(Array.from(out)).toEqual([0, 2, 4, 6]);
  });
  it('vuoto e un solo campione', () => {
    expect(resampleLinear(new Float32Array(0), 100, 200).length).toBe(0);
    expect(Array.from(resampleLinear(f(0.5), 100, 300))).toEqual([0.5, 0.5, 0.5]);
  });
});

describe('convertChannels', () => {
  it('stereo → mono fa la media', () => {
    expect(Array.from(convertChannels([f(1, 0), f(0, 1)], 1)[0])).toEqual([0.5, 0.5]);
  });
  it('mono → stereo duplica, con copie indipendenti', () => {
    const [l, r] = convertChannels([f(0.25, 0.5)], 2);
    expect(Array.from(l)).toEqual([0.25, 0.5]);
    expect(Array.from(r)).toEqual([0.25, 0.5]);
    l[0] = 1;
    expect(r[0]).toBe(0.25);
  });
  it('oltre due canali usa i primi due', () => {
    expect(convertChannels([f(1), f(2), f(3)], 2).length).toBe(2);
    expect(convertChannels([], 2)).toEqual([]);
  });
});

describe('mergeClips', () => {
  it('unisce in ordine alla frequenza del primo', () => {
    const out = mergeClips([{ sampleRate: 100, channels: [f(1, 2)] }, { sampleRate: 200, channels: [f(0, 4, 8, 12)] }], 1);
    expect(out.sampleRate).toBe(100);
    expect(Array.from(out.channels[0])).toEqual([1, 2, 0, 8]);
  });
  it('mescola mono e stereo secondo i canali richiesti', () => {
    const clips = [{ sampleRate: 10, channels: [f(1, 1)] }, { sampleRate: 10, channels: [f(0, 0), f(1, 1)] }];
    const st = mergeClips(clips, 2);
    expect(st.channels.length).toBe(2);
    expect(Array.from(st.channels[0])).toEqual([1, 1, 0, 0]);
    expect(Array.from(st.channels[1])).toEqual([1, 1, 1, 1]);
    const mono = mergeClips(clips, 1);
    expect(Array.from(mono.channels[0])).toEqual([1, 1, 0.5, 0.5]);
  });
  it('un solo pezzo non condivide la memoria; nessun pezzo dà audio vuoto', () => {
    const src = f(1, 2);
    const out = mergeClips([{ sampleRate: 10, channels: [src] }], 1);
    out.channels[0][0] = 9;
    expect(src[0]).toBe(1);
    expect(mergeClips([], 2).channels.map((c) => c.length)).toEqual([0, 0]);
  });
  it('durationOf', () => {
    expect(durationOf({ sampleRate: 100, channels: [new Float32Array(250)] })).toBe(2.5);
    expect(durationOf({ sampleRate: 100, channels: [] })).toBe(0);
  });
});

describe('applyFade', () => {
  it('rampa lineare in entrata e in uscita', () => {
    const pcm = { sampleRate: 4, channels: [f(1, 1, 1, 1, 1, 1, 1, 1)] };
    applyFade(pcm, 1, 1);
    expect(Array.from(pcm.channels[0])).toEqual([0, 0.25, 0.5, 0.75, 0.75, 0.5, 0.25, 0]);
  });
  it('sovrapposizione: le durate si dividono, nessun valore fuori scala', () => {
    const pcm = { sampleRate: 4, channels: [f(1, 1, 1, 1)] };
    applyFade(pcm, 5, 5);
    expect(Array.from(pcm.channels[0]).every((v) => v >= 0 && v <= 1)).toBe(true);
  });
  it('durata zero e audio vuoto non fanno nulla', () => {
    const pcm = { sampleRate: 4, channels: [f(1, 1)] };
    applyFade(pcm, 0, 0);
    expect(Array.from(pcm.channels[0])).toEqual([1, 1]);
    expect(() => applyFade({ sampleRate: 4, channels: [] }, 1, 1)).not.toThrow();
  });
});

describe('normalizePeak / computePeaks', () => {
  it('porta il picco al valore richiesto', () => {
    const ch = [f(0.25, -0.5)];
    const gain = normalizePeak(ch, 1);
    expect(gain).toBe(2);
    expect(peakLevel(ch)).toBe(1);
  });
  it('audio muto: guadagno 1, nessun NaN', () => {
    const ch = [f(0, 0)];
    expect(normalizePeak(ch)).toBe(1);
    expect(Array.from(ch[0])).toEqual([0, 0]);
  });
  it('computePeaks: massimo per blocco', () => {
    const p = computePeaks([f(0.1, -0.5, 0.2, 0.9)], 2);
    expect(p[0]).toBeCloseTo(0.5);
    expect(p[1]).toBeCloseTo(0.9);
    expect(computePeaks([], 4).length).toBe(4);
    expect(computePeaks([f(1)], 3).length).toBe(3);
  });
});

describe('encodeWav', () => {
  const str = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  it('intestazione corretta (stereo, 8000 Hz)', () => {
    const wav = encodeWav([f(0, 1), f(0, -1)], 8000);
    const dv = new DataView(wav.buffer);
    expect(str(wav, 0, 4)).toBe('RIFF');
    expect(str(wav, 8, 4)).toBe('WAVE');
    expect(str(wav, 12, 4)).toBe('fmt ');
    expect(str(wav, 36, 4)).toBe('data');
    expect(dv.getUint32(4, true)).toBe(wav.length - 8);
    expect(dv.getUint16(20, true)).toBe(1);
    expect(dv.getUint16(22, true)).toBe(2);
    expect(dv.getUint32(24, true)).toBe(8000);
    expect(dv.getUint32(28, true)).toBe(32000);
    expect(dv.getUint16(32, true)).toBe(4);
    expect(dv.getUint16(34, true)).toBe(16);
    expect(dv.getUint32(40, true)).toBe(8);
    expect(wav.length).toBe(wavSize(2, 2));
  });
  it('campioni intrecciati L R e valori estremi', () => {
    const dv = new DataView(encodeWav([f(1, 0), f(-1, 0.5)], 8000).buffer);
    expect(dv.getInt16(44, true)).toBe(32767);
    expect(dv.getInt16(46, true)).toBe(-32768);
    expect(dv.getInt16(48, true)).toBe(0);
    expect(dv.getInt16(50, true)).toBe(16384);
  });
  it('clipping oltre ±1 e NaN', () => {
    expect(toInt16(3)).toBe(32767);
    expect(toInt16(-3)).toBe(-32768);
    expect(toInt16(NaN)).toBe(0);
    expect(toInt16(Infinity)).toBe(32767);
  });
  it('mono e canali non supportati', () => {
    const wav = encodeWav([f(0.5)], 44100);
    expect(new DataView(wav.buffer).getUint16(22, true)).toBe(1);
    expect(() => encodeWav([], 44100)).toThrow();
    expect(() => encodeWav([f(0), f(0), f(0)], 44100)).toThrow();
  });
  it('interleave e andata e ritorno della frequenza', () => {
    expect(Array.from(interleave([f(1, 2), f(3, 4)]))).toEqual([1, 3, 2, 4]);
    expect(readWavSampleRate(encodeWav([f(0, 0)], 22050))).toBe(22050);
  });
});

describe('readWavSampleRate', () => {
  it('null per file non WAV o troncati', () => {
    expect(readWavSampleRate(new Uint8Array(10))).toBeNull();
    expect(readWavSampleRate(new TextEncoder().encode('ID3 questo non è un wav, è testo lungo abbastanza'))).toBeNull();
  });
  it('salta i blocchi prima di fmt', () => {
    const wav = encodeWav([f(0)], 16000);
    const extra = new Uint8Array(wav.length + 10);
    extra.set(wav.subarray(0, 12));
    extra.set(new TextEncoder().encode('LIST'), 12);
    new DataView(extra.buffer).setUint32(16, 2, true);
    extra.set(wav.subarray(12), 12 + 8 + 2);
    expect(readWavSampleRate(extra)).toBe(16000);
  });
});
