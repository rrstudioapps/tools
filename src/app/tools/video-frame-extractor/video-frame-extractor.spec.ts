// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_FRAMES, SHEET_GAP, baseName, clampTime, formatTime, frameName, intervalTimes, outputSize, parseTime, sheetLayout, sheetTimes,
} from './video-frame-extractor';

describe('video-frame-extractor', () => {
  it('legge i tempi nelle forme ammesse', () => {
    expect(['12', '12,5', '1:02.5', '1:02:03', ' .5 ', '90'].map(parseTime)).toEqual([12, 12.5, 62.5, 3723, 0.5, 90]);
    expect(['', 'a', '-1', '1:60', '1:2:3:4', '1.5:00', '1:', '1e3'].map(parseTime)).toEqual(Array(8).fill(null));
  });

  it('scrive i tempi', () => {
    expect(formatTime(0)).toBe('0:00.000');
    expect(formatTime(62.5, ',')).toBe('1:02,500');
    expect(formatTime(3723.004)).toBe('1:02:03.004');
    expect(formatTime(59.9999)).toBe('1:00.000');
  });

  it('istanti a intervalli', () => {
    expect(intervalTimes('', '', 1, 3)).toEqual([0, 1, 2]);
    expect(intervalTimes('', '', 1, 3.5)).toEqual([0, 1, 2, 3]);
    expect(intervalTimes('1', '2', 0.5, 3)).toEqual([1, 1.5, 2]);
    expect((intervalTimes('0', '1', 0.1, 10) as number[]).length).toBe(11);
    expect(intervalTimes('0', '100', 1, 2)).toEqual([0, 1]);
  });

  it('errori degli intervalli', () => {
    expect(intervalTimes('x', '', 1, 3)).toBe('time');
    expect(intervalTimes('2', '1', 1, 3)).toBe('range');
    expect(intervalTimes('5', '', 1, 3)).toBe('range');
    expect(intervalTimes('', '', 0, 3)).toBe('every');
    expect(intervalTimes('', '', NaN, 3)).toBe('every');
    expect(intervalTimes('', '', 0.05, (MAX_FRAMES + 1) * 0.05)).toBe('count');
  });

  it('istanti del foglio e limiti del tempo', () => {
    expect(sheetTimes(10, 5)).toEqual([1, 3, 5, 7, 9]);
    expect(clampTime(10, 10)).toBeCloseTo(9.999);
    expect(clampTime(-1, 10)).toBe(0);
    expect(clampTime(1, 0)).toBe(0);
  });

  it('misure, foglio e nomi', () => {
    expect(outputSize(1920, 1080, 640)).toEqual({ width: 640, height: 360 });
    expect(outputSize(320, 180, 640)).toEqual({ width: 320, height: 180 });
    expect(outputSize(320, 180, 0)).toEqual({ width: 320, height: 180 });
    const s = sheetLayout(2, 2, 100, 50);
    expect(s).toMatchObject({ width: 2 * 100 + 3 * SHEET_GAP, height: 2 * 50 + 3 * SHEET_GAP });
    expect(s === 'size' ? null : s.cells[3]).toEqual({ x: 100 + 2 * SHEET_GAP, y: 50 + 2 * SHEET_GAP });
    expect(sheetLayout(12, 25, 1280, 720)).toBe('size');
    expect(baseName('gita.mp4', 'v')).toBe('gita');
    expect(baseName('.webm', 'v')).toBe('v');
    expect(frameName('gita', 3723.5, 'jpg')).toBe('gita-01h02m03s500.jpg');
  });
});
