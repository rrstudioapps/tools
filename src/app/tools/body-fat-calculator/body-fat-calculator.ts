// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Grasso corporeo con il metodo delle circonferenze della US Navy (Hodgdon e Beckett, 1984). Misure in cm e kg.

export type Sex = 'm' | 'f';

export const CM_PER_IN = 2.54;
export const KG_PER_LB = 0.45359237;

/** Intervalli accettati (cm, kg): servono a intercettare errori di battitura o di unità. */
export const LIMITS = {
  height: [100, 250],
  neck: [20, 80],
  waist: [40, 250],
  hip: [50, 250],
  weight: [20, 400],
} as const;
export type Field = keyof typeof LIMITS;

export const inRange = (field: Field, v: number): boolean => Number.isFinite(v) && v >= LIMITS[field][0] && v <= LIMITS[field][1];

export interface Measures {
  sex: Sex;
  height: number;
  neck: number;
  waist: number;
  /** Obbligatorio per le donne; per gli uomini serve solo al rapporto vita-fianchi. */
  hip: number | null;
  /** Facoltativo: senza peso non si calcolano le masse né l'FFMI. */
  weight: number | null;
}

export interface Result {
  /** Percentuale di grasso; null se le misure sono incoerenti. */
  fat: number | null;
  fatMass: number | null;
  leanMass: number | null;
  ffmi: number | null;
  /** FFMI riportato a 1,80 m di altezza (Kouri e altri, 1995). */
  ffmiAdjusted: number | null;
  whr: number | null;
  whtr: number;
}

/** Percentuale di grasso dalla densità corporea (equazione di Siri); null fuori da un intervallo plausibile. */
export function navyBodyFat(sex: Sex, height: number, neck: number, waist: number, hip: number | null): number | null {
  const girth = sex === 'm' ? waist - neck : waist + (hip ?? NaN) - neck;
  if (!(girth > 0) || !(height > 0)) return null;
  const density =
    sex === 'm'
      ? 1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(height)
      : 1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(height);
  const fat = 495 / density - 450;
  return fat >= 2 && fat <= 70 ? fat : null;
}

/** null se mancano o sono fuori intervallo le misure indispensabili. */
export function computeBodyFat(m: Measures): Result | null {
  const hip = m.hip !== null && inRange('hip', m.hip) ? m.hip : null;
  if (!inRange('height', m.height) || !inRange('neck', m.neck) || !inRange('waist', m.waist) || (m.sex === 'f' && hip === null)) return null;
  const weight = m.weight !== null && inRange('weight', m.weight) ? m.weight : null;
  const fat = navyBodyFat(m.sex, m.height, m.neck, m.waist, hip);
  const fatMass = fat !== null && weight !== null ? (weight * fat) / 100 : null;
  const leanMass = fatMass !== null && weight !== null ? weight - fatMass : null;
  const metres = m.height / 100;
  const ffmi = leanMass !== null ? leanMass / metres ** 2 : null;
  return {
    fat,
    fatMass,
    leanMass,
    ffmi,
    ffmiAdjusted: ffmi !== null ? ffmi + 6.1 * (1.8 - metres) : null,
    whr: hip !== null ? m.waist / hip : null,
    whtr: m.waist / m.height,
  };
}
