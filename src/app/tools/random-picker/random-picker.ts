// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { cryptoU32, randomInt, type U32 } from '../random-number-generator/random-number-generator';

/**
 * Sorteggi a tema giochi: ruota con pesi, dadi, testa o croce e tombola. Ogni scelta usa `randomInt`
 * (`crypto.getRandomValues` con scarto dei valori che falserebbero la distribuzione). Logica pura, senza Angular.
 */

// --- ruota ----------------------------------------------------------------------------------------------------------

export interface WheelEntry {
  name: string;
  weight: number;
}

export interface ParsedEntries {
  entries: WheelEntry[];
  /** Nomi con un peso non valido (0 o oltre il massimo): non entrano nella ruota. */
  invalid: string[];
  /** Oltre `MAX_ENTRIES` voci: le eccedenti sono ignorate. */
  tooMany: boolean;
}

export const MAX_ENTRIES = 200;
export const MAX_WEIGHT = 1000;
const MAX_NAME = 60;

/** Una voce per riga; il peso facoltativo si scrive in coda: `Anna*3` (senza peso vale 1). */
export function parseEntries(text: string): ParsedEntries {
  const entries: WheelEntry[] = [];
  const invalid: string[] = [];
  let tooMany = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '') continue;
    let name = line;
    let weight = 1;
    const m = /^(.*\S)\s*\*\s*(\d+)$/.exec(line);
    if (m) {
      name = m[1];
      weight = Number(m[2]);
    }
    name = name.slice(0, MAX_NAME);
    if (weight < 1 || weight > MAX_WEIGHT) {
      invalid.push(name);
      continue;
    }
    if (entries.length >= MAX_ENTRIES) {
      tooMany = true;
      continue;
    }
    entries.push({ name, weight });
  }
  return { entries, invalid, tooMany };
}

/**
 * Indice della voce estratta con probabilità proporzionale al peso, tra quelle non escluse.
 * Restituisce -1 se non resta nessuna voce.
 */
export function pickIndex(entries: readonly WheelEntry[], excluded: ReadonlySet<number>, u32: U32 = cryptoU32): number {
  let total = 0;
  entries.forEach((e, i) => {
    if (!excluded.has(i)) total += e.weight;
  });
  if (total === 0) return -1;
  let r = randomInt(0, total - 1, u32);
  for (let i = 0; i < entries.length; i++) {
    if (excluded.has(i)) continue;
    if (r < entries[i].weight) return i;
    r -= entries[i].weight;
  }
  return -1;
}

export interface Slice {
  start: number;
  end: number;
}

/** Spicchi della ruota in gradi, in senso orario dall'alto, proporzionali ai pesi. */
export function sliceBounds(entries: readonly WheelEntry[]): Slice[] {
  const total = entries.reduce((a, e) => a + e.weight, 0);
  let acc = 0;
  return entries.map((e) => {
    const start = (acc / total) * 360;
    acc += e.weight;
    return { start, end: (acc / total) * 360 };
  });
}

const rad = (deg: number): number => ((deg - 90) * Math.PI) / 180;
const fix = (n: number): string => String(Math.round(n * 100) / 100);

/** Tracciato SVG di uno spicchio (0° = in alto). Se copre tutto il cerchio disegna due archi. */
export function slicePath(cx: number, cy: number, r: number, start: number, end: number): string {
  if (end - start >= 359.99) {
    return `M ${fix(cx - r)} ${fix(cy)} A ${r} ${r} 0 1 1 ${fix(cx + r)} ${fix(cy)} A ${r} ${r} 0 1 1 ${fix(cx - r)} ${fix(cy)} Z`;
  }
  const x0 = cx + r * Math.cos(rad(start));
  const y0 = cy + r * Math.sin(rad(start));
  const x1 = cx + r * Math.cos(rad(end));
  const y1 = cy + r * Math.sin(rad(end));
  return `M ${fix(cx)} ${fix(cy)} L ${fix(x0)} ${fix(y0)} A ${r} ${r} 0 ${end - start > 180 ? 1 : 0} 1 ${fix(x1)} ${fix(y1)} Z`;
}

/**
 * Rotazione (gradi, sempre crescente) con cui il punto della ruota a `angle` gradi finisce sotto l'indicatore in alto,
 * dopo `turns` giri completi in più rispetto alla rotazione attuale.
 */
export function rotationFor(current: number, angle: number, turns: number): number {
  return Math.ceil(current / 360) * 360 + turns * 360 + (360 - angle);
}

// --- dadi -----------------------------------------------------------------------------------------------------------

export const DICE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
export const MAX_DICE_COUNT = 20;
export const MAX_DICE_MOD = 999;

export interface DiceSpec {
  count: number;
  sides: number;
  mod: number;
}

/** Controlla i parametri dei dadi; `null` se non sono validi. */
export function normalizeDice(count: number, sides: number, mod: number): DiceSpec | null {
  if (!Number.isInteger(count) || count < 1 || count > MAX_DICE_COUNT) return null;
  if (!(DICE_SIDES as readonly number[]).includes(sides)) return null;
  if (!Number.isInteger(mod) || Math.abs(mod) > MAX_DICE_MOD) return null;
  return { count, sides, mod };
}

/** Notazione da tavolo: `2d6+3`, `d20`, `3d8-1`. */
export function diceLabel(spec: DiceSpec): string {
  return `${spec.count === 1 ? '' : spec.count}d${spec.sides}${spec.mod > 0 ? '+' + spec.mod : spec.mod < 0 ? String(spec.mod) : ''}`;
}

export function rollDice(spec: DiceSpec, u32: U32 = cryptoU32): { rolls: number[]; total: number } {
  const rolls = Array.from({ length: spec.count }, () => randomInt(1, spec.sides, u32));
  return { rolls, total: rolls.reduce((a, b) => a + b, 0) + spec.mod };
}

// --- testa o croce --------------------------------------------------------------------------------------------------

/** `true` = testa. */
export function flipCoin(u32: U32 = cryptoU32): boolean {
  return randomInt(0, 1, u32) === 1;
}

// --- tombola --------------------------------------------------------------------------------------------------------

export const TOMBOLA_MAX = 90;

/** Prossimo numero della tombola, tra quelli non ancora usciti; `null` a tabellone completo. */
export function drawTombola(drawn: readonly number[], u32: U32 = cryptoU32): number | null {
  const out = new Set(drawn);
  const left: number[] = [];
  for (let n = 1; n <= TOMBOLA_MAX; n++) if (!out.has(n)) left.push(n);
  return left.length === 0 ? null : left[randomInt(0, left.length - 1, u32)];
}
