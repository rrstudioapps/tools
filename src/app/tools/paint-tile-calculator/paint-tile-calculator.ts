// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Lunghezze in metri, salvo dove il nome dice altro. */
export const MAX_LENGTH_M = 1000;

/** Arrotonda per eccesso ignorando il rumore della virgola mobile (12,000000000001 resta 12). */
export const ceil = (n: number): number => Math.ceil(n - 1e-9);

export interface Room {
  length: number;
  width: number;
  height: number;
}

export interface Opening {
  width: number;
  height: number;
  count: number;
  /** Le porte interrompono anche il battiscopa. */
  door: boolean;
}

export const perimeter = (r: Room): number => 2 * (r.length + r.width);

export const openingsArea = (list: readonly Opening[]): number => list.reduce((s, o) => s + o.width * o.height * o.count, 0);

export const doorsWidth = (list: readonly Opening[]): number => list.reduce((s, o) => s + (o.door ? o.width * o.count : 0), 0);

// --- pittura -------------------------------------------------------------------------------------------------

export interface PaintResult {
  area: number;
  liters: number;
  cans: number;
}

/** `yieldM2` = metri quadri per litro e per mano. null se le aperture coprono tutta la superficie. */
export function paint(room: Room, openings: readonly Opening[], ceiling: boolean, coats: number, yieldM2: number, canLiters: number): PaintResult | null {
  const walls = perimeter(room) * room.height - openingsArea(openings);
  if (walls <= 1e-9) return null;
  const area = walls + (ceiling ? room.length * room.width : 0);
  const liters = (area * coats) / yieldM2;
  return { area, liters, cans: ceil(liters / canLiters) };
}

// --- piastrelle ----------------------------------------------------------------------------------------------

export interface TileInput {
  areaM2: number;
  widthCm: number;
  heightCm: number;
  jointMm: number;
  thicknessMm: number;
  wastePct: number;
  perBox: number;
}

export interface TileResult {
  tiles: number;
  boxes: number;
  /** Piastrelle che avanzano dalle scatole intere rispetto a quelle necessarie. */
  spare: number;
  /** Stucco per le fughe in kg; 0 senza fuga. */
  groutKg: number;
}

export function tiles(t: TileInput): TileResult {
  const w = t.widthCm * 10;
  const h = t.heightCm * 10;
  // ogni piastrella occupa il suo formato più una fuga
  const module = ((w + t.jointMm) * (h + t.jointMm)) / 1_000_000;
  const count = ceil((t.areaM2 / module) * (1 + t.wastePct / 100));
  const boxes = ceil(count / t.perBox);
  // formula dei produttori: (A+B)/(A×B) × spessore × fuga × 1,6 kg/dm³, misure in mm
  const groutKg = ((w + h) / (w * h)) * t.thicknessMm * t.jointMm * 1.6 * t.areaM2;
  return { tiles: count, boxes, spare: boxes * t.perBox - count, groutKg };
}

/** «12,50» → 1250 centesimi; null se non è un prezzo con al massimo due decimali. */
export function parseCents(text: string): number | null {
  const m = text.trim().match(/^(\d{1,7})(?:[.,](\d{1,2}))?$/);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}

// --- carta da parati -----------------------------------------------------------------------------------------

export interface WallpaperInput {
  perimeterM: number;
  heightM: number;
  rollWidthCm: number;
  rollLengthM: number;
  /** Rapporto del disegno (0 se senza disegno da allineare). */
  repeatCm: number;
  /** Margine totale di rifilo per telo. */
  trimCm: number;
}

export interface WallpaperResult {
  stripCm: number;
  strips: number;
  stripsPerRoll: number;
  rolls: number;
}

/** null se un telo è più lungo del rotolo. */
export function wallpaper(p: WallpaperInput): WallpaperResult | null {
  let stripCm = p.heightM * 100 + p.trimCm;
  if (p.repeatCm > 0) stripCm = ceil(stripCm / p.repeatCm) * p.repeatCm;
  const stripsPerRoll = Math.floor((p.rollLengthM * 100) / stripCm + 1e-9);
  if (stripsPerRoll < 1) return null;
  const strips = ceil((p.perimeterM * 100) / p.rollWidthCm);
  return { stripCm, strips, stripsPerRoll, rolls: ceil(strips / stripsPerRoll) };
}

// --- battiscopa ----------------------------------------------------------------------------------------------

export interface SkirtingResult {
  meters: number;
  /** Metri compreso lo sfrido. */
  total: number;
  bars: number;
}

/** null se le porte coprono tutto il perimetro. */
export function skirting(perimeterM: number, doorsM: number, wastePct: number, barM: number): SkirtingResult | null {
  const meters = perimeterM - doorsM;
  if (meters <= 1e-9) return null;
  const total = meters * (1 + wastePct / 100);
  return { meters, total, bars: ceil(total / barM) };
}
