// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  SIZE_UNITS, audioBitsPerSecond, clockText, durationFor, fileSize, toSeconds, videoBitrateFor,
} from './video-bitrate-calculator';

describe('unità', () => {
  it('MB (SI) e MiB (IEC 80000-13) distinti', () => {
    expect(SIZE_UNITS.MiB).toBe(1_048_576);
    expect(SIZE_UNITS.GiB).toBe(1_073_741_824);
    expect(SIZE_UNITS.TiB).toBe(1_099_511_627_776);
    expect(SIZE_UNITS.MB).toBe(1_000_000);
  });
});

describe('peso, bitrate e durata', () => {
  it('CD audio: 44.100 Hz × 16 bit × 2 canali = 1411,2 kbps, cioè 10.584.000 byte al minuto', () => {
    expect(fileSize(44_100 * 16 * 2, 60, 0)).toBe(10_584_000);
  });
  it('8 Mbps per un\'ora = 3,6 GB, più l\'overhead scelto', () => {
    expect(fileSize(8e6, 3600, 0)).toBe(3.6e9);
    expect(fileSize(8e6, 3600, 2)).toBeCloseTo(3.672e9, 0);
  });
  it('bitrate video per stare in un peso, tolti audio e overhead', () => {
    const audio = audioBitsPerSecond([128, 128]);
    expect(audio).toBe(256_000);
    const v = videoBitrateFor(25e6, 60, audio, 0);
    expect(v).toBeCloseTo(25e6 * 8 / 60 - 256_000, 6);
    expect(fileSize(v + audio, 60, 0)).toBeCloseTo(25e6, 3);
    expect(videoBitrateFor(1e6, 3600, 128_000, 0)).toBeLessThan(0);
  });
  it('durata che sta in uno spazio: inverso del peso', () => {
    const t = durationFor(64 * SIZE_UNITS.GB, 100e6, 0);
    expect(t).toBe(5120);
    expect(durationFor(fileSize(5e6, 1234, 3), 5e6, 3)).toBeCloseTo(1234, 6);
  });
});

describe('durata', () => {
  it('somma ore, minuti e secondi e rifiuta valori non validi', () => {
    expect(toSeconds(1, 30, 0)).toBe(5400);
    expect(toSeconds(0, 0, 1.5)).toBe(1.5);
    expect(toSeconds(0, 90, 0)).toBe(5400);
    expect(toSeconds(0, 0, 0)).toBeNull();
    expect(toSeconds(-1, 0, 10)).toBeNull();
    expect(toSeconds(null, 1, 1)).toBeNull();
    expect(toSeconds(1e9, 0, 0)).toBeNull();
  });
  it('scrive h:mm:ss per difetto', () => {
    expect(clockText(5120.9)).toBe('1:25:20');
    expect(clockText(3599.9999999)).toBe('1:00:00');
    expect(clockText(0.4)).toBe('0:00:00');
    expect(clockText(360_000)).toBe('100:00:00');
  });
});
