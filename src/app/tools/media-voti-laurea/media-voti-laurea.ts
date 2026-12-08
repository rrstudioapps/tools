// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { roundDiv } from '../calcolo-iva/iva';

/** Voto minimo per superare un esame e massimo senza lode. */
export const MIN_GRADE = 18;
export const MAX_GRADE = 30;
export const MAX_EXAMS = 100;
export const MAX_CFU = 60;
/** Valore numerico della lode nella media: 30 oppure 33, a scelta dell'utente. */
export type LodeValue = 30 | 33;
export const LODE_VALUES: readonly LodeValue[] = [30, 33];

export interface Exam {
  /** Voto 18-30; null per le idoneità (senza voto, escluse dalla media). */
  grade: number | null;
  /** Lode (solo con il 30). */
  lode: boolean;
  cfu: number;
}

// ---- Lettura di una riga ----

export interface GradeParse {
  grade: number | null;
  lode: boolean;
}

const NO_GRADE = new Set(['', '-', '–', 'id', 'idoneo', 'idoneità', 'idoneita', 'ok', 'approvato']);

/** "27", "30L", "30 e lode", "30 lode", "-" (idoneità) → voto; undefined se non è un voto valido. */
export function parseGrade(text: string): GradeParse | undefined {
  const s = text.trim().toLowerCase();
  if (NO_GRADE.has(s)) return { grade: null, lode: false };
  const m = /^(\d{1,2})\s*(l|lode|e\s+lode|cum\s+laude)?$/.exec(s);
  if (!m) return undefined;
  const g = Number(m[1]);
  if (g < MIN_GRADE || g > MAX_GRADE) return undefined;
  if (m[2] && g !== MAX_GRADE) return undefined;
  return { grade: g, lode: !!m[2] };
}

/** "9" → 9; undefined se non è un intero tra 1 e 60. */
export function parseCfu(text: string): number | undefined {
  const s = text.trim();
  if (!/^\d{1,3}$/.test(s)) return undefined;
  const n = Number(s);
  return n >= 1 && n <= MAX_CFU ? n : undefined;
}

export type RowError = 'grade' | 'cfu' | 'lode';

export interface RowCheck {
  /** Riga vuota: non conta e non dà errore. */
  empty: boolean;
  exam?: Exam;
  error?: RowError;
}

/** Controlla una riga della tabella (voto e CFU come testo, lode come casella). */
export function checkRow(gradeText: string, lodeChecked: boolean, cfuText: string): RowCheck {
  const g = gradeText.trim();
  const c = cfuText.trim();
  if (g === '' && c === '' && !lodeChecked) return { empty: true };
  const gp = parseGrade(g);
  if (!gp) return { empty: false, error: 'grade' };
  const cfu = parseCfu(c);
  if (cfu === undefined) return { empty: false, error: 'cfu' };
  const lode = gp.lode || lodeChecked;
  if (lode && gp.grade !== MAX_GRADE) return { empty: false, error: 'lode' };
  return { empty: false, exam: { grade: gp.grade, lode, cfu } };
}

// ---- Import / export da testo (una riga: «voto cfu») ----

export interface ImportResult {
  exams: Exam[];
  /** Numeri di riga (da 1) con un errore. */
  errors: number[];
  /** Oltre il massimo di esami. */
  truncated: boolean;
}

/** Ogni riga è «voto cfu» (per esempio «28 9», «30L 12», «- 6» per un'idoneità); righe vuote e che iniziano con # ignorate. */
export function parseExams(text: string): ImportResult {
  const exams: Exam[] = [];
  const errors: number[] = [];
  let truncated = false;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    const m = /^(.*?)[\s;\t]+(\d+)\s*(?:cfu)?$/i.exec(line);
    const row = m ? checkRow(m[1], false, m[2]) : undefined;
    if (!row?.exam) {
      errors.push(i + 1);
      return;
    }
    if (exams.length >= MAX_EXAMS) truncated = true;
    else exams.push(row.exam);
  });
  return { exams, errors, truncated };
}

export function examToLine(e: Exam): string {
  return `${e.grade === null ? '-' : e.grade + (e.lode ? 'L' : '')} ${e.cfu}`;
}

export function examsToText(exams: readonly Exam[]): string {
  return exams.map(examToLine).join('\n');
}

// ---- Medie ----

export interface Stats {
  /** Esami con voto. */
  count: number;
  /** CFU degli esami con voto (peso della media). */
  cfuGraded: number;
  /** CFU delle idoneità (esclusi dalla media). */
  cfuIdoneita: number;
  /** Somma voto × CFU. */
  weightedSum: number;
  /** Media ponderata sulla scala 30, in centesimi (2750 = 27,50); null senza esami con voto. */
  weightedCenti: number | null;
  /** Media aritmetica in centesimi. */
  arithmeticCenti: number | null;
  /** Media ponderata in 110esimi, in centesimi. */
  base110Centi: number | null;
}

/** Voto numerico di un esame nella media (la lode vale 30 o 33). */
export function gradeValue(e: Exam, lodeValue: LodeValue): number {
  return e.grade === null ? 0 : e.lode ? lodeValue : e.grade;
}

export function computeStats(exams: readonly Exam[], lodeValue: LodeValue): Stats {
  let count = 0;
  let cfuGraded = 0;
  let cfuIdoneita = 0;
  let weightedSum = 0;
  let plainSum = 0;
  for (const e of exams) {
    if (e.grade === null) {
      cfuIdoneita += e.cfu;
      continue;
    }
    count++;
    cfuGraded += e.cfu;
    const v = gradeValue(e, lodeValue);
    weightedSum += v * e.cfu;
    plainSum += v;
  }
  const has = count > 0;
  return {
    count,
    cfuGraded,
    cfuIdoneita,
    weightedSum,
    weightedCenti: has ? roundDiv(weightedSum * 100, cfuGraded) : null,
    arithmeticCenti: has ? roundDiv(plainSum * 100, count) : null,
    base110Centi: has ? roundDiv(weightedSum * 11000, 30 * cfuGraded) : null,
  };
}

// ---- Simulatore del voto di laurea ----

export type Rounding = 'nearest' | 'up' | 'down' | 'none';
export const ROUNDINGS: readonly Rounding[] = ['nearest', 'up', 'down', 'none'];
export const MAX_FINAL = 110;
const MAX_POINTS_CENTI = 11000;

/** "5", "2,5", "0.33" → centesimi (max 2 decimali, 0-110); null se non valido. */
export function parseCenti(text: string): number | null {
  const s = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const [i, f = ''] = s.split('.');
  const n = Number(i) * 100 + Number((f + '00').slice(0, 2));
  return n <= MAX_POINTS_CENTI ? n : null;
}

export interface DegreeResult {
  /** Base + punti, prima dell'arrotondamento (centesimi). */
  rawCenti: number;
  /** Dopo l'arrotondamento e il limite di 110 (centesimi). */
  finalCenti: number;
  /** Il totale superava 110 ed è stato limitato. */
  capped: boolean;
  /** Raggiunto il 110: la lode può essere proposta dalla commissione (all'unanimità). */
  lodePossible: boolean;
}

export function simulateDegree(base110Centi: number, pointsCenti: number, rounding: Rounding): DegreeResult {
  const raw = base110Centi + pointsCenti;
  let rounded = raw;
  if (rounding === 'nearest') rounded = roundDiv(raw, 100) * 100;
  else if (rounding === 'up') rounded = Math.ceil(raw / 100) * 100;
  else if (rounding === 'down') rounded = Math.floor(raw / 100) * 100;
  const capped = rounded > MAX_FINAL * 100;
  const finalCenti = Math.min(rounded, MAX_FINAL * 100);
  return { rawCenti: raw, finalCenti, capped, lodePossible: rounded >= MAX_FINAL * 100 };
}

// ---- «Che voto mi serve?» ----

export type NeededResult =
  | { kind: 'any' }
  | { kind: 'needed'; centi: number; atLeast: number; needsLode: boolean }
  | { kind: 'unreachable'; bestCenti: number };

/**
 * Media (scala 30, in centesimi) che servirebbe sui CFU rimanenti per chiudere alla media obiettivo.
 * `weightedSum` e `cfuGraded` vengono da computeStats; maxGrade è 30, o 33 se la lode vale 33.
 */
export function neededAverage(weightedSum: number, cfuGraded: number, targetCenti: number, remainingCfu: number, maxGrade: LodeValue): NeededResult {
  const numerator = targetCenti * (cfuGraded + remainingCfu) - 100 * weightedSum;
  const centi = -Math.floor(-numerator / remainingCfu);
  if (centi <= MIN_GRADE * 100) return { kind: 'any' };
  if (centi > maxGrade * 100) {
    return { kind: 'unreachable', bestCenti: Math.floor((100 * (weightedSum + maxGrade * remainingCfu)) / (cfuGraded + remainingCfu)) };
  }
  return { kind: 'needed', centi, atLeast: Math.ceil(centi / 100), needsLode: centi > MAX_GRADE * 100 };
}

/** Centesimi → "27,50" / "27.50" (virgola in italiano). */
export function formatCenti(centi: number, locale = 'it-IT'): string {
  const s = `${Math.floor(centi / 100)}.${String(centi % 100).padStart(2, '0')}`;
  return locale.startsWith('it') ? s.replace('.', ',') : s;
}
