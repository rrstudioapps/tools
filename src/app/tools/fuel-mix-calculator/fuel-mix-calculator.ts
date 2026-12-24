// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Miscela per motori a 2 tempi e diluizioni.
 * Rapporto di miscela 1:N = 1 parte d'olio ogni N parti di benzina (1:50 = 20 ml per litro).
 * Volumi in litri.
 */

export const MAX_LITRES = 100_000;
export const MAX_RATIO = 1000;

export const RATIO_PRESETS = [25, 32, 40, 50, 100] as const;

export type Unknown = 'oil' | 'fuel' | 'ratio';
/** «parts»: 1 di concentrato + N di acqua; «total»: 1 parte di concentrato su N totali. */
export type Convention = 'parts' | 'total';

const volume = (n: number): boolean => Number.isFinite(n) && n > 0 && n <= MAX_LITRES;
export const validRatio = (n: number): boolean => Number.isFinite(n) && n >= 1 && n <= MAX_RATIO;
export const validVolume = volume;

export interface Mix {
  fuel: number;
  oil: number;
  ratio: number;
}

/** Completa la miscela a partire da due dei tre valori (l'olio in litri); null se i dati non sono validi. */
export function solveMix(unknown: Unknown, known: Mix): Mix | null {
  const { fuel, oil, ratio } = known;
  if (unknown === 'oil') return volume(fuel) && validRatio(ratio) ? { fuel, ratio, oil: fuel / ratio } : null;
  if (unknown === 'fuel') return volume(oil) && validRatio(ratio) ? { oil, ratio, fuel: oil * ratio } : null;
  return volume(fuel) && volume(oil) && validRatio(fuel / oil) ? { fuel, oil, ratio: fuel / oil } : null;
}

export interface Correction {
  /** Cosa aggiungere: olio se la miscela è magra, benzina se è grassa. */
  add: 'oil' | 'fuel' | 'none';
  amount: number;
  /** Benzina e olio nel serbatoio dopo l'aggiunta. */
  fuel: number;
  oil: number;
}

/**
 * Porta una miscela al rapporto voluto senza buttare nulla.
 * `current` è il rapporto attuale (null = benzina senza olio), `fuel` i litri di benzina già presenti.
 */
export function correctMix(fuel: number, current: number | null, target: number): Correction | null {
  if (!volume(fuel) || !validRatio(target) || (current !== null && !validRatio(current))) return null;
  const oil = current === null ? 0 : fuel / current;
  const difference = fuel / target - oil;
  if (Math.abs(difference) < 1e-9) return { add: 'none', amount: 0, fuel, oil };
  if (difference > 0) return { add: 'oil', amount: difference, fuel, oil: oil + difference };
  const total = oil * target;
  return { add: 'fuel', amount: total - fuel, fuel: total, oil };
}

export interface Dilution {
  concentrate: number;
  water: number;
  /** Percentuale di concentrato nel totale. */
  percent: number;
}

/** Diluizione 1:n per ottenere `total` litri di soluzione. */
export function diluteByRatio(total: number, n: number, convention: Convention): Dilution | null {
  if (!volume(total) || !validRatio(n)) return null;
  const parts = convention === 'parts' ? n + 1 : n;
  const concentrate = total / parts;
  return { concentrate, water: total - concentrate, percent: 100 / parts };
}

/** Da un concentrato al `from`% a una soluzione al `to`%: C1·V1 = C2·V2. */
export function diluteByPercent(total: number, from: number, to: number): Dilution | null {
  if (!volume(total) || !(from > 0 && from <= 100) || !(to > 0 && to <= from)) return null;
  const concentrate = (total * to) / from;
  return { concentrate, water: total - concentrate, percent: (100 * to) / from };
}
