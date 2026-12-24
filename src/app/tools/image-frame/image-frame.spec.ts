// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_SETTINGS, PRESETS, clampNumber, frameLayout, gradientLine, isHexColor, outputName, type FrameSettings } from './image-frame';

const plain: FrameSettings = { ...DEFAULT_SETTINGS, padding: 0, radius: 0, border: 0, shadow: 0 };

describe('image-frame', () => {
  it('senza opzioni il file ha le misure dell’immagine', () => {
    const l = frameLayout(400, 200, plain);
    expect([l.width, l.height, l.radius, l.shadowBlur]).toEqual([400, 200, 0, 0]);
    expect(l.image).toEqual({ x: 0, y: 0, w: 400, h: 200 });
  });

  it('margine, bordo e angoli in percentuale del lato corto', () => {
    const l = frameLayout(400, 200, { ...plain, padding: 10, border: 5, radius: 10 });
    expect([l.width, l.height]).toEqual([460, 260]);
    expect(l.card).toEqual({ x: 20, y: 20, w: 420, h: 220 });
    expect(l.image).toEqual({ x: 30, y: 30, w: 400, h: 200 });
    expect([l.radius, l.innerRadius]).toEqual([30, 20]);
  });

  it('il margine si allarga per non tagliare l’ombra', () => {
    const l = frameLayout(1000, 500, { ...plain, shadow: 100 });
    expect([l.shadowBlur, l.shadowOffset]).toEqual([40, 16]);
    expect(l.card.x).toBe(56);
    expect([l.width, l.height]).toEqual([1112, 612]);
  });

  it('il cerchio usa il quadrato centrale', () => {
    const l = frameLayout(300, 101, { ...plain, shape: 'circle', border: 10 });
    expect(l.source).toEqual({ x: 99, y: 0, w: 101, h: 101 });
    expect([l.width, l.height, l.radius, l.innerRadius]).toEqual([121, 121, 60.5, 50.5]);
  });

  it('il raggio non supera metà del lato corto', () => {
    const l = frameLayout(100, 100, { ...plain, radius: 50, border: 10 });
    expect(l.radius).toBe(60);
  });

  it('sfumatura con gli angoli di CSS', () => {
    const near = (a: number, w: number, h: number) => Object.values(gradientLine(a, w, h)).map((v) => Math.round(v) + 0);
    expect(near(90, 200, 100)).toEqual([0, 50, 200, 50]);
    expect(near(0, 200, 100)).toEqual([100, 100, 100, 0]);
    expect(near(180, 200, 100)).toEqual([100, 0, 100, 100]);
    // a 45° su un quadrato va da un angolo all'altro
    expect(near(45, 100, 100)).toEqual([0, 100, 100, 0]);
  });

  it('limiti e valori non validi', () => {
    expect(clampNumber('padding', '99')).toBe(30);
    expect(clampNumber('angle', -10)).toBe(0);
    expect(clampNumber('radius', '', 4)).toBe(4);
    expect(clampNumber('shadow', 'x')).toBe(50);
    expect(isHexColor('#A1b2C3')).toBe(true);
    expect(isHexColor('red')).toBe(false);
    expect(isHexColor('#fff')).toBe(false);
    expect(PRESETS.every((p) => isHexColor(p.color) && isHexColor(p.color2))).toBe(true);
  });

  it('nomi dei file', () => {
    expect(outputName('schermata.v2.jpg', 'cornice', 'image/png')).toBe('schermata.v2-cornice.png');
    expect(outputName('a', 'framed', 'image/jpeg')).toBe('a-framed.jpg');
    expect(outputName('.png', 'framed', 'image/webp')).toBe('image-framed.webp');
  });
});
