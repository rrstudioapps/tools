// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Rotazione oraria in gradi. */
export type Rotation = 0 | 90 | 180 | 270;

/**
 * Trasformazione in forma canonica: prima l'eventuale specchio orizzontale, poi la rotazione oraria.
 * Ogni combinazione di rotazioni e specchi (le 8 simmetrie del rettangolo) si scrive in un solo modo così.
 */
export interface Transform {
  rotation: Rotation;
  /** Specchio orizzontale (sinistra↔destra) applicato prima della rotazione. */
  mirror: boolean;
}

export const IDENTITY: Transform = { rotation: 0, mirror: false };
export const ROTATIONS: readonly Rotation[] = [0, 90, 180, 270];

/** Matrice 2×2 [[a, c], [b, d]] che manda (x, y) in (a·x + c·y, b·x + d·y), con y verso il basso. */
export type Matrix = readonly [readonly [number, number], readonly [number, number]];

function mul(p: Matrix, q: Matrix): Matrix {
  return [
    [p[0][0] * q[0][0] + p[0][1] * q[1][0], p[0][0] * q[0][1] + p[0][1] * q[1][1]],
    [p[1][0] * q[0][0] + p[1][1] * q[1][0], p[1][0] * q[0][1] + p[1][1] * q[1][1]],
  ];
}

// Con l'asse y verso il basso, la rotazione oraria di 90° manda (x, y) in (−y, x).
const ROT: Record<Rotation, Matrix> = {
  0: [[1, 0], [0, 1]],
  90: [[0, -1], [1, 0]],
  180: [[-1, 0], [0, -1]],
  270: [[0, 1], [-1, 0]],
};
const FLIP_H: Matrix = [[-1, 0], [0, 1]];

/** Matrice della trasformazione (specchio, poi rotazione). */
export function toMatrix(t: Transform): Matrix {
  return t.mirror ? mul(ROT[t.rotation], FLIP_H) : ROT[t.rotation];
}

const same = (p: Matrix, q: Matrix): boolean => p[0][0] === q[0][0] && p[0][1] === q[0][1] && p[1][0] === q[1][0] && p[1][1] === q[1][1];

/** Riporta una matrice di rotazione/specchio alla forma canonica; null se non è una simmetria del rettangolo. */
export function fromMatrix(m: Matrix): Transform | null {
  for (const mirror of [false, true]) {
    for (const rotation of ROTATIONS) {
      if (same(toMatrix({ rotation, mirror }), m)) return { rotation, mirror };
    }
  }
  return null;
}

/** Rotazione oraria di 90° e specchi elementari, da comporre con `compose`. */
export const ROTATE_RIGHT: Transform = { rotation: 90, mirror: false };
export const ROTATE_LEFT: Transform = { rotation: 270, mirror: false };
export const FLIP_HORIZONTAL: Transform = { rotation: 0, mirror: true };
/** Specchio verticale (alto↔basso) = specchio orizzontale seguito da una rotazione di 180°. */
export const FLIP_VERTICAL: Transform = { rotation: 180, mirror: true };

/** Applica `first` e poi `then`. */
export function compose(first: Transform, then: Transform): Transform {
  // le matrici sono sempre simmetrie del rettangolo: il risultato esiste
  return fromMatrix(mul(toMatrix(then), toMatrix(first)))!;
}

export function isIdentity(t: Transform): boolean {
  return t.rotation === 0 && !t.mirror;
}

/** Dimensioni dopo la trasformazione: le rotazioni di 90° e 270° scambiano larghezza e altezza. */
export function outputSize(width: number, height: number, t: Transform): { width: number; height: number } {
  return t.rotation === 90 || t.rotation === 270 ? { width: height, height: width } : { width, height };
}

/** Parametri per `ctx.setTransform(a, b, c, d, e, f)` su una tela già dimensionata con `outputSize`. */
export interface CanvasTransform {
  width: number;
  height: number;
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}

/** Come disegnare un'immagine `w`×`h` per ottenere la trasformazione `t` (il centro dell'immagine va al centro della tela). */
export function canvasTransform(w: number, h: number, t: Transform): CanvasTransform {
  const m = toMatrix(t);
  const out = outputSize(w, h, t);
  const e = out.width / 2 - (m[0][0] * (w / 2) + m[0][1] * (h / 2));
  const f = out.height / 2 - (m[1][0] * (w / 2) + m[1][1] * (h / 2));
  return { width: out.width, height: out.height, a: m[0][0], b: m[1][0], c: m[0][1], d: m[1][1], e, f };
}

/** Posizione in uscita del pixel (x, y) dell'originale (utile ai test e al controllo degli angoli). */
export function mapPoint(x: number, y: number, w: number, h: number, t: Transform): { x: number; y: number } {
  const c = canvasTransform(w, h, t);
  return { x: c.a * x + c.c * y + c.e, y: c.b * x + c.d * y + c.f };
}
