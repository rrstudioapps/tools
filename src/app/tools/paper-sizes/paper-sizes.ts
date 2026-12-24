// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export const MM_PER_INCH = 25.4;
export const MAX_DPI = 10_000;
export const MAX_GSM = 2000;
export const MAX_SHEETS = 1_000_000;
export const MAX_EXTRA_G = 1_000_000;
export const MAX_SIDE_MM = 10_000;

export type Group = 'a' | 'b' | 'c' | 'us' | 'envelope' | 'photo';
export const GROUPS: readonly Group[] = ['a', 'b', 'c', 'us', 'envelope', 'photo'];

export interface PaperSize {
  id: string;
  group: Group;
  /** Nome uguale nelle due lingue. */
  name: string;
  /** Lati in millimetri, corto × lungo. */
  w: number;
  h: number;
}

/** Misure arrotondate al millimetro delle serie ISO 216 (A e B) e ISO 269 (C), dalla 0 alla 10. */
const ISO: Readonly<Record<'a' | 'b' | 'c', readonly [number, number][]>> = {
  a: [[841, 1189], [594, 841], [420, 594], [297, 420], [210, 297], [148, 210], [105, 148], [74, 105], [52, 74], [37, 52], [26, 37]],
  b: [[1000, 1414], [707, 1000], [500, 707], [353, 500], [250, 353], [176, 250], [125, 176], [88, 125], [62, 88], [44, 62], [31, 44]],
  c: [[917, 1297], [648, 917], [458, 648], [324, 458], [229, 324], [162, 229], [114, 162], [81, 114], [57, 81], [40, 57], [28, 40]],
};

const iso = (group: 'a' | 'b' | 'c'): PaperSize[] =>
  ISO[group].map(([w, h], n) => ({ id: `${group}${n}`, group, name: `${group.toUpperCase()}${n}`, w, h }));

/** Formato definito in pollici: la misura in millimetri è esatta. */
const inch = (group: Group, id: string, name: string, w: number, h: number): PaperSize => ({
  id, group, name, w: Math.round(w * MM_PER_INCH * 1000) / 1000, h: Math.round(h * MM_PER_INCH * 1000) / 1000,
});

const mm = (group: Group, id: string, name: string, w: number, h: number): PaperSize => ({ id, group, name, w, h });

export const SIZES: readonly PaperSize[] = [
  ...iso('a'),
  ...iso('b'),
  ...iso('c'),
  inch('us', 'statement', 'Half Letter', 5.5, 8.5),
  inch('us', 'executive', 'Executive', 7.25, 10.5),
  inch('us', 'letter', 'Letter', 8.5, 11),
  inch('us', 'legal', 'Legal', 8.5, 14),
  inch('us', 'tabloid', 'Tabloid / Ledger', 11, 17),
  inch('us', 'ansi-c', 'ANSI C', 17, 22),
  inch('us', 'ansi-d', 'ANSI D', 22, 34),
  inch('us', 'ansi-e', 'ANSI E', 34, 44),
  mm('envelope', 'dl', 'DL', 110, 220),
  mm('envelope', 'env-c6', 'C6', 114, 162),
  mm('envelope', 'env-c65', 'C6/C5', 114, 229),
  mm('envelope', 'env-c5', 'C5', 162, 229),
  mm('envelope', 'env-c4', 'C4', 229, 324),
  mm('envelope', 'env-c3', 'C3', 324, 458),
  inch('envelope', 'monarch', 'Monarch', 3.875, 7.5),
  inch('envelope', 'no10', 'No. 10', 4.125, 9.5),
  mm('photo', 'id-35x45', '35×45 mm', 35, 45),
  mm('photo', 'f9x13', '9×13 cm', 89, 127),
  mm('photo', 'f10x15', '10×15 cm', 102, 152),
  mm('photo', 'f13x18', '13×18 cm', 127, 178),
  mm('photo', 'f15x20', '15×20 cm', 152, 203),
  mm('photo', 'f20x25', '20×25 cm', 203, 254),
  mm('photo', 'f20x30', '20×30 cm', 203, 305),
  mm('photo', 'f30x45', '30×45 cm', 305, 457),
];

export const findSize = (id: string): PaperSize | undefined => SIZES.find((s) => s.id === id);

export const mmToIn = (v: number): number => v / MM_PER_INCH;
export const mmToPx = (v: number, dpi: number): number => Math.round((v * dpi) / MM_PER_INCH);

/** Peso di un foglio in grammi: area in m² × grammatura in g/m². */
export const sheetGrams = (wMm: number, hMm: number, gsm: number): number => (wMm * hMm * gsm) / 1e6;

export const validDpi = (n: number | null): n is number => n !== null && n >= 1 && n <= MAX_DPI;
export const validGsm = (n: number | null): n is number => n !== null && n > 0 && n <= MAX_GSM;
export const validSheets = (n: number | null): n is number => n !== null && Number.isInteger(n) && n >= 1 && n <= MAX_SHEETS;
export const validExtra = (n: number | null): n is number => n !== null && n >= 0 && n <= MAX_EXTRA_G;
export const validSide = (n: number | null): n is number => n !== null && n > 0 && n <= MAX_SIDE_MM;

export interface Box {
  w: number;
  h: number;
}

/** Rettangoli in scala dentro un riquadro `width` × `height`, con la stessa scala per tutti. */
export function scaleBoxes(boxes: readonly Box[], width: number, height: number): Box[] {
  const k = Math.min(width / Math.max(...boxes.map((b) => b.w)), height / Math.max(...boxes.map((b) => b.h)));
  return boxes.map((b) => ({ w: b.w * k, h: b.h * k }));
}
