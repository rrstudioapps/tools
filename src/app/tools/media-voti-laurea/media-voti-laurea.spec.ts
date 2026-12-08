// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import {
  Exam,
  checkRow,
  computeStats,
  examsToText,
  formatCenti,
  neededAverage,
  parseCenti,
  parseCfu,
  parseExams,
  parseGrade,
  simulateDegree,
} from './media-voti-laurea';

const ex = (grade: number | null, cfu: number, lode = false): Exam => ({ grade, cfu, lode });

describe('lettura dei voti', () => {
  it('voti validi, lode e idoneità', () => {
    expect(parseGrade('27')).toEqual({ grade: 27, lode: false });
    expect(parseGrade('30L')).toEqual({ grade: 30, lode: true });
    expect(parseGrade('30 e lode')).toEqual({ grade: 30, lode: true });
    expect(parseGrade('30 Lode')).toEqual({ grade: 30, lode: true });
    expect(parseGrade('-')).toEqual({ grade: null, lode: false });
    expect(parseGrade('idoneo')).toEqual({ grade: null, lode: false });
  });
  it('rifiuta voti fuori scala e lode sul 29', () => {
    for (const bad of ['17', '31', '0', '2x', '29L', 'abc', '27,5']) expect(parseGrade(bad)).toBeUndefined();
  });
  it('CFU: interi da 1 a 60', () => {
    expect(parseCfu('9')).toBe(9);
    expect(parseCfu(' 60 ')).toBe(60);
    for (const bad of ['0', '61', '-3', '1,5', '', 'x']) expect(parseCfu(bad)).toBeUndefined();
  });
  it('checkRow: riga vuota, idoneità, errori, lode da casella', () => {
    expect(checkRow('', false, '').empty).toBe(true);
    expect(checkRow('', false, '6').exam).toEqual(ex(null, 6));
    expect(checkRow('40', false, '6').error).toBe('grade');
    expect(checkRow('28', false, '').error).toBe('cfu');
    expect(checkRow('28', true, '6').error).toBe('lode');
    expect(checkRow('30', true, '6').exam).toEqual(ex(30, 6, true));
  });
});

describe('import / export', () => {
  it('importa righe «voto cfu», ignora vuote e commenti', () => {
    const r = parseExams('# esami\n28 9\n\n30L 12\n- 6\n27\t6\n24 3 cfu\n30 e lode 9');
    expect(r.exams).toEqual([ex(28, 9), ex(30, 12, true), ex(null, 6), ex(27, 6), ex(24, 3), ex(30, 9, true)]);
    expect(r.errors).toEqual([]);
  });
  it('segnala le righe sbagliate e non le importa', () => {
    const r = parseExams('28 9\nfoo bar\n31 6\n27\n26 0');
    expect(r.exams).toEqual([ex(28, 9)]);
    expect(r.errors).toEqual([2, 3, 4, 5]);
  });
  it('export e re-import coincidono', () => {
    const exams = [ex(28, 9), ex(30, 12, true), ex(null, 6)];
    expect(examsToText(exams)).toBe('28 9\n30L 12\n- 6');
    expect(parseExams(examsToText(exams)).exams).toEqual(exams);
  });
  it('oltre 100 esami: tronca e lo dice', () => {
    const r = parseExams(Array(101).fill('28 6').join('\n'));
    expect(r.exams.length).toBe(100);
    expect(r.truncated).toBe(true);
  });
});

describe('medie', () => {
  it('ponderata, aritmetica e in 110 (idoneità escluse)', () => {
    const s = computeStats([ex(28, 9), ex(30, 12), ex(24, 6), ex(null, 6)], 30);
    // (28*9 + 30*12 + 24*6) / 27 = 756/27 = 28
    expect(s.weightedCenti).toBe(2800);
    expect(s.cfuGraded).toBe(27);
    expect(s.cfuIdoneita).toBe(6);
    expect(s.arithmeticCenti).toBe(2733); // 82/3 = 27,333
    expect(s.base110Centi).toBe(10267); // 28*110/30 = 102,666…
  });
  it('lode a 30 o a 33', () => {
    const exams = [ex(30, 10, true), ex(27, 10)];
    expect(computeStats(exams, 30).weightedCenti).toBe(2850);
    expect(computeStats(exams, 33).weightedCenti).toBe(3000);
  });
  it('senza esami con voto: nessuna media', () => {
    const s = computeStats([ex(null, 6)], 30);
    expect(s.weightedCenti).toBeNull();
    expect(s.base110Centi).toBeNull();
    expect(computeStats([], 30).count).toBe(0);
  });
  it('arrotonda al centesimo (27,666… → 27,67)', () => {
    expect(computeStats([ex(28, 1), ex(28, 1), ex(27, 1)], 30).weightedCenti).toBe(2767);
  });
});

describe('simulatore del voto di laurea', () => {
  it('parseCenti', () => {
    expect(parseCenti('5')).toBe(500);
    expect(parseCenti('2,5')).toBe(250);
    expect(parseCenti('0.33')).toBe(33);
    for (const bad of ['', '-1', '1,234', '111', 'x', '1,']) expect(parseCenti(bad)).toBeNull();
  });
  it('arrotondamenti', () => {
    expect(simulateDegree(10267, 500, 'nearest').finalCenti).toBe(10800); // 107,67
    expect(simulateDegree(10267, 500, 'down').finalCenti).toBe(10700);
    expect(simulateDegree(10267, 500, 'up').finalCenti).toBe(10800);
    expect(simulateDegree(10267, 500, 'none').finalCenti).toBe(10767);
    expect(simulateDegree(10250, 500, 'nearest').finalCenti).toBe(10800); // 107,50 → 108
  });
  it('limite di 110 e lode possibile', () => {
    const r = simulateDegree(10800, 700, 'nearest');
    expect(r.finalCenti).toBe(11000);
    expect(r.capped).toBe(true);
    expect(r.lodePossible).toBe(true);
    const s = simulateDegree(10800, 100, 'none');
    expect(s.capped).toBe(false);
    expect(s.lodePossible).toBe(false);
  });
});

describe('che voto mi serve', () => {
  it('caso normale: 27 CFU a 28, altri 27 CFU, obiettivo 27,00', () => {
    // S = 756, D = 27, R = 27: serve (27*54 - 756)/27 = 26
    expect(neededAverage(756, 27, 2700, 27, 30)).toEqual({ kind: 'needed', centi: 2600, atLeast: 26, needsLode: false });
  });
  it('arrotonda per eccesso al centesimo', () => {
    // obiettivo 28,00 con S=756, D=27, R=20: (28*47 - 756)/20 = 28,0 → 2800 esatti
    expect(neededAverage(756, 27, 2800, 20, 30)).toMatchObject({ centi: 2800 });
    // obiettivo 28,50, R=20: (28,5*47 - 756)/20 = 29,175 → 2918
    expect(neededAverage(756, 27, 2850, 20, 30)).toMatchObject({ centi: 2918, atLeast: 30 });
  });
  it('già raggiunto con qualsiasi voto', () => {
    expect(neededAverage(756, 27, 2000, 10, 30)).toEqual({ kind: 'any' });
  });
  it('non raggiungibile, con la media massima possibile', () => {
    const r = neededAverage(756, 27, 3000, 10, 30);
    expect(r.kind).toBe('unreachable');
    // (756 + 300)/37 = 28,54
    expect(r).toEqual({ kind: 'unreachable', bestCenti: 2854 });
  });
  it('con la lode a 33 un obiettivo oltre 30 diventa raggiungibile e richiede lode', () => {
    const r = neededAverage(756, 27, 2950, 27, 33);
    expect(r).toMatchObject({ kind: 'needed', needsLode: true });
  });
  it('nessun esame fatto: serve esattamente l\'obiettivo', () => {
    expect(neededAverage(0, 0, 2700, 30, 30)).toMatchObject({ kind: 'needed', centi: 2700 });
  });
});

describe('formato', () => {
  it('centesimi', () => {
    expect(formatCenti(2750)).toBe('27,50');
    expect(formatCenti(2750, 'en-GB')).toBe('27.50');
    expect(formatCenti(5)).toBe('0,05');
  });
});
