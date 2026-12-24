// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Costo di una stampa 3D. I soldi sono in centesimi interi (il prezzo dell'energia in milionesimi di euro per kWh),
// ogni voce si arrotonda una volta sola e il totale è la somma delle voci mostrate.

export const MATERIALS = { pla: 1.24, petg: 1.27, abs: 1.04, asa: 1.07, tpu: 1.21, nylon: 1.14, pc: 1.2 } as const;
export type MaterialId = keyof typeof MATERIALS;

/** mm² di sezione di un filamento di diametro dato. */
const area = (diameterMm: number): number => Math.PI * (diameterMm / 2) ** 2;

/** Metri di filamento che pesano `grams`: g / (g/cm³) = cm³ = 1000 mm³; mm³ / mm² = mm. */
export function lengthFromWeight(grams: number, density: number, diameterMm: number): number {
  return grams / density / area(diameterMm);
}

export function weightFromLength(metres: number, density: number, diameterMm: number): number {
  return metres * area(diameterMm) * density;
}

export interface PrintJob {
  /** Filamento di un pezzo, supporti compresi, in grammi (senza scarto). */
  grams: number;
  wastePct: number;
  pricePerKgCents: number;
  minutes: number;
  powerW: number;
  energyMicroPerKwh: number;
  printerCents: number;
  lifeHours: number;
  otherCents: number;
  markupPct: number;
  copies: number;
}

export interface Cost {
  /** Filamento consumato per pezzo, scarto compreso, in grammi. */
  usedGrams: number;
  materialCents: number;
  energyWh: number;
  energyCents: number;
  wearCents: number;
  otherCents: number;
  unitCents: number;
  unitPriceCents: number;
  totalCents: number;
  totalPriceCents: number;
}

export function printCost(j: PrintJob): Cost {
  const milligrams = Math.round((Math.round(j.grams * 1000) * (10_000 + Math.round(j.wastePct * 100))) / 10_000);
  const materialCents = Math.round((milligrams * j.pricePerKgCents) / 1_000_000);
  const energyWh = Math.round((Math.round(j.powerW * 10) * j.minutes) / 600);
  // Wh / 1000 · milionesimi di euro / 10_000 = centesimi
  const energyCents = Math.round((energyWh * j.energyMicroPerKwh) / 10_000_000);
  const wearCents = Math.round((j.printerCents * j.minutes) / (j.lifeHours * 60));
  const unitCents = materialCents + energyCents + wearCents + j.otherCents;
  const unitPriceCents = Math.round((unitCents * (10_000 + Math.round(j.markupPct * 100))) / 10_000);
  return {
    usedGrams: milligrams / 1000,
    materialCents,
    energyWh,
    energyCents,
    wearCents,
    otherCents: j.otherCents,
    unitCents,
    unitPriceCents,
    totalCents: unitCents * j.copies,
    totalPriceCents: unitPriceCents * j.copies,
  };
}
