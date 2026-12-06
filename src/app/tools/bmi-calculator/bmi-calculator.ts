// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Classi OMS dell'indice di massa corporea (adulti). */
export type BmiClass = 'under' | 'normal' | 'over' | 'obese1' | 'obese2' | 'obese3';
export type Sex = 'm' | 'f';
export type Activity = 'sedentary' | 'light' | 'moderate' | 'active' | 'veryActive';
export type Goal = 'lose20' | 'lose10' | 'maintain' | 'gain10';

/** Limiti accettati (kg, cm, anni): fuori da qui l'input è quasi certamente un errore di battitura. */
export const LIMITS = { weightMin: 20, weightMax: 500, heightMin: 100, heightMax: 250, ageMin: 1, ageMax: 120, adultAge: 18 } as const;

/** Moltiplicatori del livello di attività (metabolismo basale → fabbisogno giornaliero). */
export const ACTIVITY_FACTORS: Record<Activity, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  veryActive: 1.9,
};

/** Moltiplicatori degli obiettivi: -20 %, -10 %, mantenimento, +10 % delle calorie. */
export const GOAL_FACTORS: Record<Goal, number> = { lose20: 0.8, lose10: 0.9, maintain: 1, gain10: 1.1 };
export const GOALS: Goal[] = ['lose20', 'lose10', 'maintain', 'gain10'];

/** Soglie OMS del BMI (limite inferiore incluso) e confini del peso nella norma (18,5 – 24,9). */
const NORMAL_MIN = 18.5;
const NORMAL_MAX = 24.9;

const LB_TO_KG = 0.45359237;
const IN_TO_CM = 2.54;

/** Arrotonda a un decimale (metà verso l'alto). */
export const round1 = (x: number): number => Math.round(x * 10) / 10;
/** Arrotonda all'intero più vicino (metà verso l'alto). */
export const round0 = (x: number): number => Math.round(x);

export const lbToKg = (lb: number): number => lb * LB_TO_KG;

/** Piedi e pollici → cm; null se i piedi non sono un numero ≥ 0 o i pollici non stanno in [0, 12). */
export function feetInchesToCm(feet: number, inches: number): number | null {
  if (!Number.isFinite(feet) || !Number.isFinite(inches) || feet < 0 || inches < 0 || inches >= 12) return null;
  return (feet * 12 + inches) * IN_TO_CM;
}

/** Classe OMS di un BMI (già arrotondato a un decimale, come mostrato all'utente). */
export function classifyBmi(bmi: number): BmiClass {
  if (bmi < NORMAL_MIN) return 'under';
  if (bmi < 25) return 'normal';
  if (bmi < 30) return 'over';
  if (bmi < 35) return 'obese1';
  if (bmi < 40) return 'obese2';
  return 'obese3';
}

export type BmiResult =
  | { ok: true; bmi: number; cls: BmiClass; minKg: number; maxKg: number }
  | { ok: false; error: 'weight' | 'height' };

/** BMI = kg / m², un decimale; intervallo di peso nella norma (BMI 18,5–24,9) per l'altezza, un decimale. */
export function computeBmi(weightKg: number, heightCm: number): BmiResult {
  if (!Number.isFinite(weightKg) || weightKg < LIMITS.weightMin || weightKg > LIMITS.weightMax) return { ok: false, error: 'weight' };
  if (!Number.isFinite(heightCm) || heightCm < LIMITS.heightMin || heightCm > LIMITS.heightMax) return { ok: false, error: 'height' };
  const m = heightCm / 100;
  const bmi = round1(weightKg / (m * m));
  return { ok: true, bmi, cls: classifyBmi(bmi), minKg: round1(NORMAL_MIN * m * m), maxKg: round1(NORMAL_MAX * m * m) };
}

/** Età valida (intero 1–120)? */
export const isValidAge = (age: number): boolean => Number.isInteger(age) && age >= LIMITS.ageMin && age <= LIMITS.ageMax;
/** Il BMI per adulti e la formula di Mifflin-St Jeor non valgono sotto i 18 anni. */
export const isMinor = (age: number): boolean => isValidAge(age) && age < LIMITS.adultAge;

/** Metabolismo basale, Mifflin-St Jeor, non arrotondato: 10·kg + 6,25·cm − 5·anni + 5 (uomo) o − 161 (donna). */
export function basalMetabolicRate(weightKg: number, heightCm: number, age: number, sex: Sex): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'm' ? 5 : -161);
}

export interface EnergyResult {
  /** Metabolismo basale, kcal/giorno, intero. */
  bmr: number;
  /** Fabbisogno giornaliero (basale × attività), kcal, intero. */
  tdee: number;
  /** Calorie per ogni obiettivo, calcolate dal fabbisogno non arrotondato, interi. */
  goals: Record<Goal, number>;
}

export type EnergyOutcome = { ok: true; value: EnergyResult } | { ok: false; error: 'weight' | 'height' | 'age' | 'minor' };

export function computeEnergy(weightKg: number, heightCm: number, age: number, sex: Sex, activity: Activity): EnergyOutcome {
  const b = computeBmi(weightKg, heightCm);
  if (!b.ok) return b;
  if (!isValidAge(age)) return { ok: false, error: 'age' };
  if (isMinor(age)) return { ok: false, error: 'minor' };
  const bmr = basalMetabolicRate(weightKg, heightCm, age, sex);
  const tdee = bmr * ACTIVITY_FACTORS[activity];
  const goals = {} as Record<Goal, number>;
  for (const g of GOALS) goals[g] = round0(tdee * GOAL_FACTORS[g]);
  return { ok: true, value: { bmr: round0(bmr), tdee: round0(tdee), goals } };
}
