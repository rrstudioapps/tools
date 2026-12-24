// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Caduta di tensione di una linea in DC, AC monofase e AC trifase. La lunghezza è quella di sola andata.
// ΔV = b · L · I · (ρ/S · cosφ + x · sinφ), con b = 2 in DC e monofase e √3 in trifase (caduta fra le fasi);
// in DC cosφ = 1 e x = 0.

export type System = 'dc' | 'single' | 'three';
export type Material = 'cu' | 'al';

/** Resistività a 20 °C (Ω·mm²/m) e coefficiente di temperatura: rame IEC 60028, alluminio IEC 60889. */
export const MATERIALS: Record<Material, { rho20: number; alpha: number }> = {
  cu: { rho20: 1 / 58, alpha: 0.00393 },
  al: { rho20: 0.028264, alpha: 0.00403 },
};

/** Sezioni commerciali in mm². */
export const SECTIONS = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400] as const;

export function resistivity(material: Material, celsius: number): number {
  const m = MATERIALS[material];
  return m.rho20 * (1 + m.alpha * (celsius - 20));
}

export interface Line {
  system: System;
  material: Material;
  /** Lunghezza di sola andata, m. */
  length: number;
  current: number;
  voltage: number;
  /** Sezione di un conduttore, mm². */
  section: number;
  temperature: number;
  cosPhi: number;
  /** Reattanza in mΩ/m. */
  reactance: number;
  maxDropPct: number;
}

export interface Drop {
  dropV: number;
  dropPct: number;
  endV: number;
  lossW: number;
  /** Resistenza di un conduttore, Ω. */
  resistance: number;
  /** Sezione teorica minima per la caduta ammessa; null se nessuna sezione basta (pesa solo la reattanza). */
  minSection: number | null;
  /** Prima sezione commerciale non inferiore alla minima; null se non esiste nell'elenco. */
  standardSection: number | null;
}

export function voltageDrop(l: Line): Drop {
  const b = l.system === 'three' ? Math.sqrt(3) : 2;
  const cos = l.system === 'dc' ? 1 : l.cosPhi;
  const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
  const x = l.system === 'dc' ? 0 : l.reactance / 1000;
  const rho = resistivity(l.material, l.temperature);
  const perMetre = (rho / l.section) * cos + x * sin;
  const dropV = b * l.length * l.current * perMetre;
  const resistance = (rho * l.length) / l.section;
  const conductors = l.system === 'three' ? 3 : 2;
  // resistenza per metro ammessa, tolta la parte della reattanza
  const room = (l.voltage * l.maxDropPct) / 100 / (b * l.length * l.current) - x * sin;
  const minSection = room > 0 ? (rho * cos) / room : null;
  // la tolleranza evita di saltare una sezione che coincide con la minima a meno dell'arrotondamento
  const standardSection = minSection === null ? null : (SECTIONS.find((s) => s >= minSection * (1 - 1e-9)) ?? null);
  return {
    dropV,
    dropPct: (dropV / l.voltage) * 100,
    endV: l.voltage - dropV,
    lossW: conductors * l.current * l.current * resistance,
    resistance,
    minSection,
    standardSection,
  };
}
