// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { AVOGADRO, FormulaError, convert, empirical, molarMass, parseFormula } from './molar-mass';

const atoms = (f: string) => Object.fromEntries(parseFormula(f).atoms);
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return (e as FormulaError).code;
  }
  return 'ok';
};

describe('parseFormula', () => {
  it('parentesi annidate, pedici Unicode, stato', () => {
    expect(atoms('H2O')).toEqual({ H: 2, O: 1 });
    expect(atoms('Ca(OH)2')).toEqual({ Ca: 1, O: 2, H: 2 });
    expect(atoms('K4[Fe(CN)6]')).toEqual({ K: 4, Fe: 1, C: 6, N: 6 });
    expect(atoms('Mg3(PO4)2')).toEqual({ Mg: 3, P: 2, O: 8 });
    expect(atoms('C₆H₁₂O₆')).toEqual({ C: 6, H: 12, O: 6 });
    expect(atoms('NaCl (aq)')).toEqual({ Na: 1, Cl: 1 });
    expect(atoms('CH3COOH')).toEqual({ C: 2, H: 4, O: 2 });
  });

  it('idrati con punto medio, asterisco o punto, anche con coefficiente decimale', () => {
    const blue = { Cu: 1, S: 1, O: 9, H: 10 };
    expect(atoms('CuSO4·5H2O')).toEqual(blue);
    expect(atoms('CuSO4.5H2O')).toEqual(blue);
    expect(atoms('CuSO4*5H2O')).toEqual(blue);
    expect(atoms('CaSO4·0,5H2O')).toEqual({ Ca: 1, S: 1, O: 4.5, H: 1 });
    expect(atoms('CaSO4·0.5H2O')).toEqual({ Ca: 1, S: 1, O: 4.5, H: 1 });
    expect(atoms('2H2O')).toEqual({ H: 4, O: 2 });
  });

  it('cariche', () => {
    const c = (f: string) => parseFormula(f).charge;
    expect([c('Na+'), c('Cl-'), c('Fe3+'), c('Fe^3+'), c('SO4^2-'), c('SO4²⁻'), c('NH4+'), c('NO3−'), c('[Cu(NH3)4]2+'), c('PO4^-3')]).toEqual([
      1, -1, 3, 3, -2, -2, 1, -1, 2, -3,
    ]);
    expect(atoms('NH4+')).toEqual({ N: 1, H: 4 });
    expect(atoms('Fe3+')).toEqual({ Fe: 1 });
    expect(c('H2O')).toBe(0);
    expect(code(() => parseFormula('SO42-'))).toBe('charge');
  });

  it('errori', () => {
    expect(code(() => parseFormula(''))).toBe('empty');
    expect(code(() => parseFormula('Xx2'))).toBe('element');
    expect(code(() => parseFormula('h2o'))).toBe('case');
    expect(code(() => parseFormula('Ca(OH'))).toBe('paren');
    expect(code(() => parseFormula('CaOH)2'))).toBe('paren');
    expect(code(() => parseFormula('Ca(OH]2'))).toBe('paren');
    expect(code(() => parseFormula('()'))).toBe('emptyGroup');
    expect(code(() => parseFormula('H0'))).toBe('count');
    expect(code(() => parseFormula('(C1000000)1000000'))).toBe('count');
    expect(code(() => parseFormula('H2O?'))).toBe('char');
    expect(code(() => parseFormula('CuSO4·'))).toBe('empty');
    expect(code(() => parseFormula('CuSO4.'))).toBe('empty');
    expect(code(() => parseFormula('C'.repeat(201)))).toBe('long');
    expect(code(() => parseFormula('('.repeat(30) + 'H' + ')'.repeat(30)))).toBe('paren');
  });
});

describe('molarMass', () => {
  it.each([
    ['H2O', 18.015],
    ['CO2', 44.009],
    ['C6H12O6', 180.156],
    ['NaCl', 58.44],
    ['H2SO4', 98.072],
    ['CuSO4·5H2O', 249.677],
    ['CaCO3', 100.086],
  ])('%s', (f, mass) => expect(molarMass(f).mass).toBeCloseTo(mass, 3));

  it('Co e CO sono diversi', () => {
    expect(molarMass('Co').mass).toBeCloseTo(58.933, 3);
    expect(molarMass('CO').mass).toBeCloseTo(28.01, 3);
  });

  it('composizione, Hill, radioattivi', () => {
    const w = molarMass('H2O');
    expect(w.parts.map((p) => p.percent.toFixed(2))).toEqual(['11.19', '88.81']);
    expect(molarMass('OHCH2CH3').hill).toBe('C₂H₆O');
    expect(molarMass('H2SO4').hill).toBe('H₂O₄S');
    expect(molarMass('UO2').radioactive).toEqual([]);
    expect(molarMass('TcO4-').radioactive).toEqual(['Tc']);
  });
});

describe('convert', () => {
  it('grammi, moli, particelle', () => {
    const r = convert(36.03, 'grams', 18.015);
    expect(r.moles).toBeCloseTo(2, 10);
    expect(r.particles / AVOGADRO).toBeCloseTo(2, 10);
    expect(convert(1, 'moles', 58.44).grams).toBeCloseTo(58.44);
    expect(convert(AVOGADRO, 'particles', 10).grams).toBeCloseTo(10);
  });
});

describe('empirical', () => {
  it('glucosio: CH₂O e C₆H₁₂O₆', () => {
    const r = empirical('C 40,0\nH 6,71\nO 53,29', 180.16);
    expect(r.formula).toBe('CH₂O');
    expect(r.molecular).toEqual({ factor: 6, formula: 'C₆H₁₂O₆' });
    expect(r.total).toBeCloseTo(100);
  });

  it('rapporti frazionari moltiplicati', () => {
    expect(empirical('Fe: 69,94; O: 30,06').formula).toBe('Fe₂O₃');
    expect(empirical('P=43.64\nO=56.36').formula).toBe('O₅P₂');
  });

  it('massa molare incoerente: niente formula molecolare', () => expect(empirical('C 40\nH 6.7\nO 53.3', 45).molecular).toBeNull());

  it('errori', () => {
    expect(code(() => empirical(''))).toBe('empty');
    expect(code(() => empirical('C quaranta'))).toBe('percent');
    expect(code(() => empirical('C 40\nC 60'))).toBe('percent');
    expect(code(() => empirical('C 140'))).toBe('percent');
    expect(code(() => empirical('Zz 10'))).toBe('element');
  });
});
