// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { LIMITS, VIDEO_MIMES, audioWarnings, captureErrorKind, elapsedMs, extForMime, formatDuration, newClock, pauseClock, pickMime, startClock, supportState } from './screen-recorder';

describe('formatDuration', () => {
  it('formatta minuti, secondi e ore', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(61_999)).toBe('1:01');
    expect(formatDuration(3_600_000)).toBe('1:00:00');
    expect(formatDuration(7_322_000)).toBe('2:02:02');
  });
  it('valori strani valgono 0', () => {
    expect(formatDuration(-1)).toBe('0:00');
    expect(formatDuration(Infinity)).toBe('0:00');
    expect(formatDuration(NaN)).toBe('0:00');
  });
});

describe('orologio con pausa', () => {
  it('somma i tratti e si ferma in pausa', () => {
    let c = startClock(newClock(), 0);
    c = pauseClock(c, 4000);
    expect(elapsedMs(c, 99_000)).toBe(4000);
    c = startClock(c, 100_000);
    expect(elapsedMs(c, 101_000)).toBe(5000);
  });
  it('operazioni ripetute sono innocue e il tempo non va indietro', () => {
    const c = startClock(newClock(), 500);
    expect(startClock(c, 900)).toBe(c);
    expect(elapsedMs(c, 100)).toBe(0);
    const p = newClock();
    expect(pauseClock(p, 5)).toBe(p);
  });
});

describe('pickMime', () => {
  it('preferisce WebM, poi MP4', () => {
    expect(pickMime(() => true)?.ext).toBe('webm');
    expect(pickMime((m) => m === 'video/mp4')).toEqual({ mime: 'video/mp4', ext: 'mp4' });
  });
  it('null se nessun formato o se il controllo lancia', () => {
    expect(pickMime(() => false)).toBeNull();
    expect(pickMime(() => { throw new Error('x'); })).toBeNull();
    expect(pickMime(() => true, [])).toBeNull();
  });
  it('estensioni', () => {
    expect(extForMime(VIDEO_MIMES[3])).toBe('mp4');
    expect(extForMime('video/webm;codecs=vp9,opus')).toBe('webm');
    expect(extForMime('video/ogg')).toBe('ogv');
    expect(extForMime('boh')).toBe('bin');
  });
});

describe('supportState', () => {
  it('rileva ciò che manca', () => {
    expect(supportState(false, true)).toBe('nodisplay');
    expect(supportState(true, false)).toBe('norecorder');
    expect(supportState(true, true)).toBe('ok');
    expect(supportState(false, false)).toBe('nodisplay');
  });
});

describe('captureErrorKind', () => {
  it('classifica gli errori', () => {
    expect(captureErrorKind('NotAllowedError')).toBe('denied');
    expect(captureErrorKind('NotReadableError')).toBe('busy');
    expect(captureErrorKind('NotFoundError')).toBe('nodevice');
    expect(captureErrorKind('')).toBe('other');
  });
});

describe('audioWarnings', () => {
  it('avvisa solo di ciò che è mancato', () => {
    expect(audioWarnings(true, 0, false, false)).toEqual(['noSystemAudio']);
    expect(audioWarnings(true, 1, true, true)).toEqual([]);
    expect(audioWarnings(false, 0, true, false)).toEqual(['noMic']);
    expect(audioWarnings(true, 0, true, false)).toEqual(['noSystemAudio', 'noMic']);
    expect(audioWarnings(false, 0, false, false)).toEqual([]);
  });
});

describe('LIMITS', () => {
  it('è crescente', () => {
    expect([...LIMITS]).toEqual([...LIMITS].sort((a, b) => a - b));
  });
});
