// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  FLIP_HORIZONTAL,
  FLIP_VERTICAL,
  IDENTITY,
  ROTATE_LEFT,
  ROTATE_RIGHT,
  ROTATIONS,
  type Transform,
  canvasTransform,
  compose,
  fromMatrix,
  isIdentity,
  mapPoint,
  outputSize,
  toMatrix,
} from './image-rotate-flip';

const ALL: Transform[] = ROTATIONS.flatMap((rotation) => [false, true].map((mirror) => ({ rotation, mirror })));

describe('outputSize', () => {
  it('90° e 270° scambiano larghezza e altezza', () => {
    expect(outputSize(400, 300, ROTATE_RIGHT)).toEqual({ width: 300, height: 400 });
    expect(outputSize(400, 300, ROTATE_LEFT)).toEqual({ width: 300, height: 400 });
  });
  it('0° e 180° e gli specchi senza rotazione non le cambiano', () => {
    expect(outputSize(400, 300, IDENTITY)).toEqual({ width: 400, height: 300 });
    expect(outputSize(400, 300, { rotation: 180, mirror: false })).toEqual({ width: 400, height: 300 });
    expect(outputSize(400, 300, FLIP_HORIZONTAL)).toEqual({ width: 400, height: 300 });
    expect(outputSize(400, 300, FLIP_VERTICAL)).toEqual({ width: 400, height: 300 });
  });
  it('specchio con rotazione di 90° scambia', () => {
    expect(outputSize(400, 300, { rotation: 90, mirror: true })).toEqual({ width: 300, height: 400 });
  });
});

describe('matrici', () => {
  it('fromMatrix inverte toMatrix per tutte le 8 simmetrie, tutte diverse fra loro', () => {
    const seen = new Set<string>();
    for (const t of ALL) {
      expect(fromMatrix(toMatrix(t))).toEqual(t);
      seen.add(JSON.stringify(toMatrix(t)));
    }
    expect(seen.size).toBe(8);
  });
  it('rifiuta matrici che non sono simmetrie', () => {
    expect(fromMatrix([[2, 0], [0, 1]])).toBeNull();
    expect(fromMatrix([[1, 1], [0, 1]])).toBeNull();
  });
  it('lo specchio ha determinante -1, la rotazione +1', () => {
    const det = (t: Transform) => toMatrix(t)[0][0] * toMatrix(t)[1][1] - toMatrix(t)[0][1] * toMatrix(t)[1][0];
    for (const t of ALL) expect(det(t)).toBe(t.mirror ? -1 : 1);
  });
});

describe('composizione', () => {
  it('quattro rotazioni a destra tornano all\'identità', () => {
    let t = IDENTITY;
    for (let i = 0; i < 4; i++) t = compose(t, ROTATE_RIGHT);
    expect(isIdentity(t)).toBe(true);
  });
  it('sinistra annulla destra', () => {
    expect(isIdentity(compose(ROTATE_RIGHT, ROTATE_LEFT))).toBe(true);
  });
  it('due specchi uguali si annullano', () => {
    expect(isIdentity(compose(FLIP_HORIZONTAL, FLIP_HORIZONTAL))).toBe(true);
    expect(isIdentity(compose(FLIP_VERTICAL, FLIP_VERTICAL))).toBe(true);
  });
  it('specchio orizzontale + verticale = rotazione di 180°', () => {
    expect(compose(FLIP_HORIZONTAL, FLIP_VERTICAL)).toEqual({ rotation: 180, mirror: false });
  });
  it('l\'ordine conta: specchio poi rotazione ≠ rotazione poi specchio', () => {
    const a = compose(FLIP_HORIZONTAL, ROTATE_RIGHT);
    const b = compose(ROTATE_RIGHT, FLIP_HORIZONTAL);
    expect(a).not.toEqual(b);
    expect(a).toEqual({ rotation: 90, mirror: true });
  });
  it('l\'identità è neutra e la composizione è associativa', () => {
    for (const a of ALL) {
      expect(compose(a, IDENTITY)).toEqual(a);
      expect(compose(IDENTITY, a)).toEqual(a);
      for (const b of ALL) for (const c of ALL) expect(compose(compose(a, b), c)).toEqual(compose(a, compose(b, c)));
    }
  });
});

describe('canvasTransform e mapPoint (immagine 400×300)', () => {
  const W = 400;
  const H = 300;
  it('identità', () => {
    expect(mapPoint(0, 0, W, H, IDENTITY)).toEqual({ x: 0, y: 0 });
    expect(mapPoint(W, H, W, H, IDENTITY)).toEqual({ x: W, y: H });
  });
  it('rotazione a destra: l\'angolo in alto a sinistra va in alto a destra', () => {
    expect(mapPoint(0, 0, W, H, ROTATE_RIGHT)).toEqual({ x: 300, y: 0 });
    expect(mapPoint(W, 0, W, H, ROTATE_RIGHT)).toEqual({ x: 300, y: 400 });
    expect(mapPoint(0, H, W, H, ROTATE_RIGHT)).toEqual({ x: 0, y: 0 });
  });
  it('rotazione a sinistra: l\'angolo in alto a sinistra va in basso a sinistra', () => {
    expect(mapPoint(0, 0, W, H, ROTATE_LEFT)).toEqual({ x: 0, y: 400 });
  });
  it('180°', () => {
    expect(mapPoint(0, 0, W, H, { rotation: 180, mirror: false })).toEqual({ x: W, y: H });
  });
  it('specchio orizzontale e verticale', () => {
    expect(mapPoint(0, 0, W, H, FLIP_HORIZONTAL)).toEqual({ x: W, y: 0 });
    expect(mapPoint(0, 0, W, H, FLIP_VERTICAL)).toEqual({ x: 0, y: H });
  });
  it('tutti gli angoli restano dentro la tela per tutte le 8 trasformazioni', () => {
    for (const t of ALL) {
      const o = outputSize(W, H, t);
      for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
        const p = mapPoint(x, y, W, H, t);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(o.width);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeLessThanOrEqual(o.height);
      }
    }
  });
  it('la tela ha le dimensioni di outputSize e la composizione coincide con i punti mappati in sequenza', () => {
    expect(canvasTransform(W, H, ROTATE_RIGHT)).toMatchObject({ width: 300, height: 400 });
    const t = compose(FLIP_HORIZONTAL, ROTATE_RIGHT);
    const mid = mapPoint(10, 20, W, H, FLIP_HORIZONTAL);
    const step = mapPoint(mid.x, mid.y, W, H, ROTATE_RIGHT);
    // la seconda trasformazione lavora sull'immagine già specchiata, che ha le stesse dimensioni
    expect(mapPoint(10, 20, W, H, t)).toEqual(step);
  });
  it('dimensioni dispari: nessun mezzo pixel nei parametri', () => {
    const c = canvasTransform(401, 301, ROTATE_RIGHT);
    expect(Number.isInteger(c.e)).toBe(true);
    expect(Number.isInteger(c.f)).toBe(true);
  });
});
