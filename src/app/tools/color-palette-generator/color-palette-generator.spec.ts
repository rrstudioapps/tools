// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { rgbToOklch } from '../color-converter/color-convert';
import {
  SCALE_STEPS, buildPalette, colorScale, contrastOf, exportPalette, harmony, levelOf, readColor,
} from './color-palette-generator';

const rgb = (hex: string) => {
  const c = readColor(hex);
  if (!c) throw new Error('colore non valido ' + hex);
  return c;
};
const hexes = (s: { hex: string }[]) => s.map((x) => x.hex);

describe('readColor', () => {
  it('legge HEX con e senza #, abbreviati, nomi e rgb()', () => {
    expect(readColor('#3b82f6')).toEqual({ r: 59, g: 130, b: 246 });
    expect(readColor('3B82F6')).toEqual({ r: 59, g: 130, b: 246 });
    expect(readColor('#f00')).toEqual({ r: 255, g: 0, b: 0 });
    expect(readColor('rebeccapurple')).toEqual({ r: 102, g: 51, b: 153 });
    expect(readColor('rgb(0, 128, 0)')).toEqual({ r: 0, g: 128, b: 0 });
  });
  it('rifiuta testo non valido, vuoto e trasparente', () => {
    expect(readColor('')).toBeNull();
    expect(readColor('#12')).toBeNull();
    expect(readColor('nonuncolore')).toBeNull();
    expect(readColor('transparent')).toBeNull();
  });
});

describe('armonie', () => {
  const red = rgb('#ff0000');
  it('HSL: complementare, triade e tetrade del rosso', () => {
    expect(hexes(harmony(red, 'complementary', 'hsl'))).toEqual(['#ff0000', '#00ffff']);
    expect(hexes(harmony(red, 'triadic', 'hsl'))).toEqual(['#ff0000', '#00ff00', '#0000ff']);
    expect(hexes(harmony(red, 'tetradic', 'hsl'))).toEqual(['#ff0000', '#80ff00', '#00ffff', '#8000ff']);
  });
  it('HSL: analoga con il colore base in mezzo', () => {
    const a = harmony(red, 'analogous', 'hsl');
    expect(hexes(a)).toEqual(['#ff0080', '#ff0000', '#ff8000']);
    expect(a.map((s) => !!s.base)).toEqual([false, true, false]);
    expect(a.map((s) => s.name)).toEqual(['-30°', '0°', '+30°']);
  });
  it('OKLCH: ruota la tinta di 180° e mantiene luminosità e croma', () => {
    const base = rgb('#3b82f6');
    const [, comp] = harmony(base, 'complementary', 'oklch');
    const a = rgbToOklch(base);
    const b = rgbToOklch(rgb(comp.hex));
    expect(Math.abs(b.l - a.l)).toBeLessThan(0.03);
    const dh = Math.abs(((b.h - a.h + 360) % 360) - 180);
    expect(dh).toBeLessThan(6);
  });
  it('monocromatica: 5 campioni dal più scuro al più chiaro, base al centro', () => {
    for (const space of ['oklch', 'hsl'] as const) {
      const m = harmony(rgb('#3b82f6'), 'monochromatic', space);
      expect(m).toHaveLength(5);
      expect(m[2].base).toBe(true);
      expect(m[2].hex).toBe('#3b82f6');
      const ls = m.map((s) => rgbToOklch(rgb(s.hex)).l);
      for (let i = 1; i < ls.length; i++) expect(ls[i]).toBeGreaterThan(ls[i - 1]);
    }
  });
  it('grigio: le armonie restano grigie (croma zero)', () => {
    const [, c] = harmony(rgb('#808080'), 'complementary', 'oklch');
    const x = rgb(c.hex);
    expect(Math.abs(x.r - x.g)).toBeLessThanOrEqual(1);
    expect(Math.abs(x.g - x.b)).toBeLessThanOrEqual(1);
  });
  it('tutti i campioni sono HEX validi anche per colori molto saturi (gamut)', () => {
    for (const hex of ['#00ffff', '#ff00ff', '#0000ff', '#ffff00']) {
      for (const space of ['oklch', 'hsl'] as const) {
        const set = buildPalette(rgb(hex), space);
        for (const s of [...set.scale, ...Object.values(set.harmonies).flat()]) expect(s.hex).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });
});

describe('scala 50-900', () => {
  it('ha 10 gradini e il colore base al 500', () => {
    for (const space of ['oklch', 'hsl'] as const) {
      const s = colorScale(rgb('#3b82f6'), space);
      expect(s.map((x) => x.name)).toEqual(SCALE_STEPS.map(String));
      expect(s[5]).toEqual({ name: '500', hex: '#3b82f6', base: true });
      expect(s.filter((x) => x.base)).toHaveLength(1);
    }
  });
  it('la luminosità scende in modo stretto da 50 a 900', () => {
    for (const hex of ['#3b82f6', '#ef4444', '#22c55e', '#f59e0b', '#7c3aed']) {
      for (const space of ['oklch', 'hsl'] as const) {
        const ls = colorScale(rgb(hex), space).map((x) => rgbToOklch(rgb(x.hex)).l);
        for (let i = 1; i < ls.length; i++) expect(ls[i]).toBeLessThan(ls[i - 1]);
      }
    }
  });
  it('il 50 è quasi bianco e il 900 quasi nero', () => {
    const s = colorScale(rgb('#3b82f6'), 'oklch');
    expect(rgbToOklch(rgb(s[0].hex)).l).toBeGreaterThan(0.95);
    expect(rgbToOklch(rgb(s[9].hex)).l).toBeLessThan(0.3);
  });
  it('mantiene la tinta (OKLCH) lungo la scala', () => {
    const s = colorScale(rgb('#3b82f6'), 'oklch').map((x) => rgbToOklch(rgb(x.hex)));
    for (const o of s.slice(1, 9)) expect(Math.abs(o.h - s[5].h)).toBeLessThan(8);
  });
  it('colore base molto chiaro o molto scuro: scala valida e senza inversioni', () => {
    for (const hex of ['#ffffff', '#000000', '#fafafa', '#050505']) {
      const s = colorScale(rgb(hex), 'oklch');
      expect(s).toHaveLength(10);
      const ls = s.map((x) => rgbToOklch(rgb(x.hex)).l);
      for (let i = 1; i < ls.length; i++) expect(ls[i]).toBeLessThanOrEqual(ls[i - 1] + 1e-9);
    }
  });
});

describe('contrasto WCAG', () => {
  it('valori noti', () => {
    const w = contrastOf('#ffffff');
    expect(w.white).toBeCloseTo(1, 5);
    expect(w.black).toBeCloseTo(21, 5);
    expect(w.best).toBe('black');
    const k = contrastOf('#000000');
    expect(k.white).toBeCloseTo(21, 5);
    expect(k.best).toBe('white');
    expect(contrastOf('#767676').white).toBeCloseTo(4.54, 2);
    expect(contrastOf('#777777').white).toBeCloseTo(4.48, 2);
    expect(contrastOf('#3b82f6').white).toBeCloseTo(3.68, 2);
  });
  it('livelli', () => {
    expect(levelOf(21)).toBe('aaa');
    expect(levelOf(7)).toBe('aaa');
    expect(levelOf(6.99)).toBe('aa');
    expect(levelOf(4.5)).toBe('aa');
    expect(levelOf(4.49)).toBe('large');
    expect(levelOf(3)).toBe('large');
    expect(levelOf(2.99)).toBe('fail');
    expect(contrastOf('#767676').whiteLevel).toBe('aa');
    expect(contrastOf('#777777').whiteLevel).toBe('large');
  });
});

describe('esportazione', () => {
  const set = buildPalette(rgb('#3b82f6'), 'oklch');
  it('variabili CSS con il nome sanificato', () => {
    const css = exportPalette(set, 'Brand Blu!', 'css');
    expect(css.startsWith(':root {\n  --brand-blu-50: ')).toBe(true);
    expect(css).toContain('--brand-blu-500: #3b82f6;');
    expect(css).toContain('--brand-blu-complementary-1: ');
    expect(css).not.toContain('analogous-3');
    expect(css.endsWith('\n}')).toBe(true);
  });
  it('JSON valido con scala e armonie', () => {
    const j = JSON.parse(exportPalette(set, 'brand', 'json'));
    expect(Object.keys(j.brand)).toEqual(SCALE_STEPS.map(String));
    expect(j.brand['500']).toBe('#3b82f6');
    expect(j.harmonies.tetradic).toHaveLength(4);
    expect(j.harmonies.monochromatic).toHaveLength(5);
  });
  it('config Tailwind e @theme di Tailwind 4', () => {
    const tw = exportPalette(set, 'brand', 'tailwind');
    expect(tw).toContain("module.exports");
    expect(tw).toContain("          500: '#3b82f6',");
    expect(tw).toContain("'brand-triadic-2': '");
    expect(tw).not.toContain('--');
    const t4 = exportPalette(set, 'brand', 'tailwind4');
    expect(t4.startsWith('@theme {\n  --color-brand-50: ')).toBe(true);
    expect(t4).toContain('--color-brand-500: #3b82f6;');
  });
  it('nome vuoto o che inizia con una cifra', () => {
    expect(exportPalette(set, '', 'css')).toContain('--color-50:');
    expect(exportPalette(set, '2024', 'css')).toContain('--c-2024-50:');
    expect(exportPalette(set, '2024', 'tailwind')).toContain("'c-2024': {");
  });
});
