// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { LIMITS, elapsedMs, encodeWav, extForMime, formatDuration, levelFromTimeDomain, mediaErrorKind, newClock, pauseClock, pickMime, startClock, toInt16, wavSize } from './audio-recorder';

describe('formatDuration', () => {
  it('formatta minuti e secondi', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(5_900)).toBe('0:05');
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(3_599_000)).toBe('59:59');
  });
  it('aggiunge le ore', () => {
    expect(formatDuration(3_600_000)).toBe('1:00:00');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
  });
  it('gestisce valori strani', () => {
    expect(formatDuration(-5)).toBe('0:00');
    expect(formatDuration(NaN)).toBe('0:00');
  });
});

describe('orologio con pausa', () => {
  it('somma i tratti e si ferma in pausa', () => {
    let c = startClock(newClock(), 1000);
    expect(elapsedMs(c, 1500)).toBe(500);
    c = pauseClock(c, 2000);
    expect(elapsedMs(c, 9000)).toBe(1000);
    c = startClock(c, 10_000);
    expect(elapsedMs(c, 10_250)).toBe(1250);
  });
  it('avvio e pausa ripetuti non cambiano lo stato', () => {
    const c = startClock(newClock(), 100);
    expect(startClock(c, 500)).toBe(c);
    const p = newClock();
    expect(pauseClock(p, 100)).toBe(p);
  });
  it('un orologio che va indietro non dà tempi negativi', () => {
    expect(elapsedMs(startClock(newClock(), 1000), 900)).toBe(0);
  });
});

describe('pickMime', () => {
  it('sceglie il primo formato supportato', () => {
    expect(pickMime((m) => m === 'audio/mp4')).toEqual({ mime: 'audio/mp4', ext: 'm4a' });
    expect(pickMime(() => true)).toEqual({ mime: 'audio/webm;codecs=opus', ext: 'webm' });
  });
  it('restituisce null se nessuno è supportato o se il controllo lancia', () => {
    expect(pickMime(() => false)).toBeNull();
    expect(pickMime(() => { throw new Error('x'); })).toBeNull();
  });
  it('estensioni dei tipi', () => {
    expect(extForMime('audio/ogg;codecs=opus')).toBe('ogg');
    expect(extForMime('AUDIO/WEBM')).toBe('webm');
    expect(extForMime('audio/wav')).toBe('wav');
    expect(extForMime('x/y')).toBe('bin');
  });
});

describe('mediaErrorKind', () => {
  it('classifica gli errori', () => {
    expect(mediaErrorKind('NotAllowedError')).toBe('denied');
    expect(mediaErrorKind('NotFoundError')).toBe('nodevice');
    expect(mediaErrorKind('NotReadableError')).toBe('busy');
    expect(mediaErrorKind('Boh')).toBe('other');
  });
});

describe('levelFromTimeDomain', () => {
  it('silenzio, picco e tetto', () => {
    expect(levelFromTimeDomain(new Uint8Array([128, 128, 128]))).toBe(0);
    expect(levelFromTimeDomain(new Uint8Array([128, 192, 64]))).toBeCloseTo(0.5);
    expect(levelFromTimeDomain(new Uint8Array([0, 255]))).toBe(1);
    expect(levelFromTimeDomain(new Uint8Array([]))).toBe(0);
  });
});

describe('WAV', () => {
  it('toInt16 taglia e gestisce NaN', () => {
    expect(toInt16(1)).toBe(32767);
    expect(toInt16(-1)).toBe(-32768);
    expect(toInt16(5)).toBe(32767);
    expect(toInt16(NaN)).toBe(0);
  });
  it('intestazione e dati mono', () => {
    const w = encodeWav([new Float32Array([0, 1, -1])], 48000);
    expect(w.length).toBe(wavSize(3, 1));
    const dv = new DataView(w.buffer);
    expect(String.fromCharCode(...w.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...w.slice(8, 12))).toBe('WAVE');
    expect(dv.getUint32(4, true)).toBe(w.length - 8);
    expect(dv.getUint16(22, true)).toBe(1);
    expect(dv.getUint32(24, true)).toBe(48000);
    expect(dv.getUint32(40, true)).toBe(6);
    expect(dv.getInt16(44, true)).toBe(0);
    expect(dv.getInt16(46, true)).toBe(32767);
    expect(dv.getInt16(48, true)).toBe(-32768);
  });
  it('stereo intrecciato', () => {
    const w = encodeWav([new Float32Array([1, 0]), new Float32Array([-1, 0])], 44100);
    const dv = new DataView(w.buffer);
    expect(dv.getUint16(22, true)).toBe(2);
    expect(dv.getUint32(28, true)).toBe(44100 * 4);
    expect(dv.getInt16(44, true)).toBe(32767);
    expect(dv.getInt16(46, true)).toBe(-32768);
    expect(w.length).toBe(wavSize(2, 2));
  });
  it('rifiuta canali e frequenze non validi', () => {
    expect(() => encodeWav([], 44100)).toThrow();
    expect(() => encodeWav([new Float32Array(1), new Float32Array(1), new Float32Array(1)], 44100)).toThrow();
    expect(() => encodeWav([new Float32Array(1)], 0)).toThrow();
  });
  it('audio vuoto dà solo l\'intestazione', () => {
    expect(encodeWav([new Float32Array(0)], 44100).length).toBe(44);
  });
});

describe('LIMITS', () => {
  it('è crescente', () => {
    expect([...LIMITS]).toEqual([...LIMITS].sort((a, b) => a - b));
  });
});
