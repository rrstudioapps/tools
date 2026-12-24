// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { BY_SYMBOL, ELEMENTS, configuration, neighbor, occupation, position, search } from './periodic-table';

const el = (s: string) => BY_SYMBOL.get(s)!;

describe('dati', () => {
  it('118 elementi con numeri atomici continui e simboli e nomi unici', () => {
    expect(ELEMENTS.map((e) => e.z)).toEqual(Array.from({ length: 118 }, (_, i) => i + 1));
    expect(BY_SYMBOL.size).toBe(118);
    expect(new Set(ELEMENTS.map((e) => e.it)).size).toBe(118);
    expect(new Set(ELEMENTS.map((e) => e.en)).size).toBe(118);
    for (const e of ELEMENTS) {
      expect(e.symbol, e.symbol).toMatch(/^[A-Z][a-z]?$/);
      expect(e.it && e.en && e.mass > 0, e.symbol).toBeTruthy();
    }
  });

  it('masse crescenti salvo le inversioni note', () => {
    const down = ELEMENTS.slice(1).filter((e, i) => e.mass <= ELEMENTS[i].mass).map((e) => e.symbol);
    // K, Ni, I, Pa, Np, Am: inversioni vere; le altre sono numeri di massa uguali o più bassi di isotopi radioattivi
    expect(down).toEqual(['K', 'Ni', 'I', 'Pa', 'Np', 'Am', 'Bk', 'Hs', 'Mc']);
  });

  it('radioattivi tra parentesi', () => {
    expect(el('Tc').radioactive && el('Tc').mass === 97).toBe(true);
    expect(el('U').radioactive).toBe(false);
  });

  it('valori di riferimento', () => {
    expect([el('H').mass, el('C').mass, el('O').mass, el('Fe').mass, el('U').mass]).toEqual([1.008, 12.011, 15.999, 55.845, 238.03]);
    expect(el('F').electronegativity).toBe(3.98);
    expect(el('He').electronegativity).toBeNull();
  });

  it('periodi e gruppi', () => {
    const perPeriod = [1, 2, 3, 4, 5, 6, 7].map((p) => ELEMENTS.filter((e) => e.period === p).length);
    expect(perPeriod).toEqual([2, 8, 8, 18, 18, 32, 32]);
    expect(ELEMENTS.filter((e) => e.group === 1).map((e) => e.symbol)).toEqual(['H', 'Li', 'Na', 'K', 'Rb', 'Cs', 'Fr']);
    expect(ELEMENTS.filter((e) => e.group === 3).map((e) => e.symbol)).toEqual(['Sc', 'Y', 'Lu', 'Lr']);
    expect(ELEMENTS.filter((e) => e.group === 18).map((e) => e.symbol)).toEqual(['He', 'Ne', 'Ar', 'Kr', 'Xe', 'Rn', 'Og']);
    expect(ELEMENTS.filter((e) => e.group === null)).toHaveLength(28);
    expect(['Fe', 'Ag', 'Pb', 'Hf'].map((s) => el(s).group)).toEqual([8, 11, 14, 4]);
  });

  it('blocchi', () => {
    const count = (b: string) => ELEMENTS.filter((e) => e.block === b).length;
    expect([count('s'), count('p'), count('d'), count('f')]).toEqual([14, 36, 40, 28]);
    expect(el('He').block).toBe('s');
  });

  it('ogni posizione della griglia è occupata da un solo elemento', () => {
    expect(new Set(ELEMENTS.map((e) => `${position(e).row}:${position(e).col}`)).size).toBe(118);
  });
});

describe('configurazione elettronica', () => {
  it('la somma degli elettroni è Z', () => {
    for (const e of ELEMENTS) expect([...occupation(e.z).values()].reduce((a, b) => a + b, 0), e.symbol).toBe(e.z);
  });

  it('nessun sottolivello oltre la capienza', () => {
    const cap: Record<string, number> = { s: 2, p: 6, d: 10, f: 14 };
    for (const e of ELEMENTS) for (const [o, n] of occupation(e.z)) expect(n > 0 && n <= cap[o[1]], e.symbol + o).toBe(true);
  });

  it.each([
    ['H', '1s¹'],
    ['He', '1s²'],
    ['C', '[He] 2s² 2p²'],
    ['Cr', '[Ar] 3d⁵ 4s¹'],
    ['Fe', '[Ar] 3d⁶ 4s²'],
    ['Cu', '[Ar] 3d¹⁰ 4s¹'],
    ['Pd', '[Kr] 4d¹⁰'],
    ['La', '[Xe] 5d¹ 6s²'],
    ['Gd', '[Xe] 4f⁷ 5d¹ 6s²'],
    ['Lu', '[Xe] 4f¹⁴ 5d¹ 6s²'],
    ['Au', '[Xe] 4f¹⁴ 5d¹⁰ 6s¹'],
    ['U', '[Rn] 5f³ 6d¹ 7s²'],
    ['Lr', '[Rn] 5f¹⁴ 7s² 7p¹'],
    ['Og', '[Rn] 5f¹⁴ 6d¹⁰ 7s² 7p⁶'],
  ])('%s', (s, c) => expect(configuration(el(s).z)).toBe(c));
});

describe('frecce', () => {
  it('salta i vuoti e si ferma al bordo', () => {
    expect(neighbor(1, 'right')).toBe(2);
    expect(neighbor(2, 'left')).toBe(1);
    expect(neighbor(1, 'left')).toBe(1);
    expect(neighbor(1, 'down')).toBe(3);
    expect(neighbor(el('Lu').z, 'down')).toBe(el('Lr').z);
    expect(neighbor(el('Fr').z, 'down')).toBe(87);
    expect(neighbor(el('La').z, 'down')).toBe(el('Ac').z);
    expect(neighbor(118, 'right')).toBe(118);
  });
});

describe('ricerca', () => {
  const s = (query: string) => search({ query, block: '', category: '' }).map((e) => e.symbol);
  it('per numero, simbolo, nome nelle due lingue, senza accenti', () => {
    expect(s('26')).toEqual(['Fe']);
    expect(s('co')[0]).toBe('Co');
    expect(s('ferro')).toEqual(['Fe']);
    expect(s('iron')).toEqual(['Fe']);
    expect(s('OSSIG')).toEqual(['O']);
    expect(s('zzz')).toEqual([]);
    expect(s('')).toHaveLength(118);
  });
  it('filtri', () => {
    expect(search({ query: '', block: '', category: 'noble' })).toHaveLength(7);
    expect(search({ query: '', block: 'f', category: '' })).toHaveLength(28);
    expect(search({ query: 'fe', block: 'p', category: '' })).toEqual([]);
  });
});
