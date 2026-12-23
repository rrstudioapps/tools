// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_OPTIONS, decodeOverrides, encodeOverrides, fieldNumber, generate, isValidBasis, isValidTemplate, parseAreas, type Options } from './css-layout-generator';

const ok = (o: Partial<Options>) => {
  const r = generate(o);
  if (!r.ok) throw new Error('errore ' + r.error);
  return r;
};

describe('css-layout-generator: template', () => {
  it('accetta template di tracce comuni', () => {
    expect(isValidTemplate('1fr 2fr')).toBe(true);
    expect(isValidTemplate('repeat(auto-fit, minmax(160px, 1fr))')).toBe(true);
    expect(isValidTemplate('200px 1fr 10%')).toBe(true);
  });
  it('rifiuta caratteri pericolosi, parentesi sbilanciate e testi vuoti o lunghi', () => {
    expect(isValidTemplate('')).toBe(false);
    expect(isValidTemplate('1fr; color: red')).toBe(false);
    expect(isValidTemplate('1fr } body {')).toBe(false);
    expect(isValidTemplate('repeat(2, 1fr')).toBe(false);
    expect(isValidTemplate('1fr)')).toBe(false);
    expect(isValidTemplate('1fr '.repeat(100))).toBe(false);
  });
  it('valida la basis', () => {
    for (const b of ['auto', '0', '200px', '50%', '12.5rem', 'content']) expect(isValidBasis(b)).toBe(true);
    for (const b of ['', 'red', '10', '1e3px', 'calc(1px)']) expect(isValidBasis(b)).toBe(false);
  });
});

describe('css-layout-generator: Grid', () => {
  it('3 colonne con gap uguale', () => {
    const r = ok({ mode: 'grid' });
    expect(r.css).toContain('display: grid;');
    expect(r.css).toContain('grid-template-columns: repeat(3, 1fr);');
    expect(r.css).toContain('gap: 16px;');
    expect(r.css).not.toContain('grid-template-rows');
    expect(r.items).toHaveLength(6);
    expect(r.html).toContain('<div class="item">6</div>');
    expect(r.container['grid-template-columns']).toBe('repeat(3, 1fr)');
  });
  it('template libero e righe', () => {
    const r = ok({ cols: { mode: 'template', count: 3, template: 'repeat(auto-fit,   minmax(160px, 1fr))' }, rows: { mode: 'template', count: 1, template: 'auto 1fr' } });
    expect(r.css).toContain('grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));');
    expect(r.css).toContain('grid-template-rows: auto 1fr;');
  });
  it('gap diverso tra righe e colonne e gap zero', () => {
    expect(ok({ gap: 8, columnGap: 24 }).css).toContain('gap: 8px 24px;');
    expect(ok({ gap: 0, columnGap: 0 }).css).not.toContain('gap');
  });
  it('allineamenti scritti solo se diversi dal predefinito', () => {
    const r = ok({ justifyItems: 'center', alignItems: 'end', justifyContent: 'space-between', alignContent: 'center' });
    for (const s of ['justify-items: center;', 'align-items: end;', 'justify-content: space-between;', 'align-content: center;']) expect(r.css).toContain(s);
    expect(ok({}).css).not.toContain('justify-items');
  });
  it('template non valido: errore sulle colonne o sulle righe', () => {
    expect(generate({ cols: { mode: 'template', count: 3, template: 'x; y' } })).toEqual({ ok: false, error: 'cols' });
    expect(generate({ rows: { mode: 'template', count: 3, template: '' } })).toEqual({ ok: false, error: 'rows' });
  });
  it('numero di elementi e gap fuori limiti', () => {
    expect(generate({ count: 0 })).toEqual({ ok: false, error: 'count' });
    expect(generate({ count: 99 })).toEqual({ ok: false, error: 'count' });
    expect(generate({ count: NaN })).toEqual({ ok: false, error: 'count' });
    expect(generate({ gap: -1 })).toEqual({ ok: false, error: 'gap' });
    expect(generate({ columnGap: 9999 })).toEqual({ ok: false, error: 'gap' });
  });
});

describe('css-layout-generator: aree con nome', () => {
  const areas = 'header header\nmain sidebar\nfooter footer';
  it('legge le aree', () => {
    const a = parseAreas(areas);
    expect(a.ok && a.names).toEqual(['header', 'main', 'sidebar', 'footer']);
  });
  it('genera template-areas, un elemento per area e colonne dedotte', () => {
    const r = ok({ areas, cols: { mode: 'count', count: 5, template: '' }, rows: { mode: 'count', count: 9, template: '' } });
    expect(r.css).toContain('grid-template-areas:\n    "header header"\n    "main sidebar"\n    "footer footer";');
    expect(r.css).toContain('grid-template-columns: repeat(2, 1fr);');
    expect(r.css).toContain('grid-template-rows: repeat(3, 1fr);');
    expect(r.css).toContain('.item-header {\n  grid-area: header;\n}');
    expect(r.items.map((i) => i.label)).toEqual(['header', 'main', 'sidebar', 'footer']);
    expect(r.html).toContain('<div class="item item-sidebar">sidebar</div>');
    expect(r.items[0].style['grid-area']).toBe('header');
  });
  it('celle vuote con il punto', () => {
    const r = ok({ areas: 'a .\n. b' });
    expect(r.css).toContain('"a ."');
    expect(r.items).toHaveLength(2);
  });
  it('errori: righe diseguali, nome non valido, area non rettangolare, troppo grande', () => {
    expect(generate({ areas: 'a b\nc' })).toEqual({ ok: false, error: 'areasShape' });
    expect(generate({ areas: 'a-b 1x' })).toEqual({ ok: false, error: 'areasName' });
    expect(generate({ areas: 'a"; x' })).toEqual({ ok: false, error: 'areasName' });
    expect(generate({ areas: 'a b\nb a' })).toEqual({ ok: false, error: 'areasRect' });
    expect(generate({ areas: 'a b a' })).toEqual({ ok: false, error: 'areasRect' });
    expect(generate({ areas: Array(13).fill('a').join(' ') })).toEqual({ ok: false, error: 'areasTooBig' });
  });
});

describe('css-layout-generator: Flexbox', () => {
  const flex: Partial<Options> = { mode: 'flex', count: 4 };
  it('predefiniti: solo display e gap', () => {
    const r = ok(flex);
    expect(r.css).toBe('.container {\n  display: flex;\n  gap: 16px;\n}');
    expect(r.items).toHaveLength(4);
  });
  it('direzione, wrap, allineamenti', () => {
    const r = ok({ ...flex, direction: 'column-reverse', wrap: 'wrap', justifyContent: 'center', alignItems: 'flex-end', alignContent: 'space-around' });
    for (const s of ['flex-direction: column-reverse;', 'flex-wrap: wrap;', 'justify-content: center;', 'align-items: flex-end;', 'align-content: space-around;']) expect(r.css).toContain(s);
  });
  it('grow/shrink/basis comuni a tutti gli elementi', () => {
    const r = ok({ ...flex, item: { grow: 1, shrink: 0, basis: '200px' } });
    expect(r.css).toContain('.item {\n  flex: 1 0 200px;\n}');
    expect(r.items[2].style['flex']).toBe('1 0 200px');
  });
  it('eccezione per un elemento', () => {
    const r = ok({ ...flex, overrides: { 2: { grow: 2, shrink: 1, basis: '30%' } } });
    expect(r.css).toContain('.item-2 {\n  flex: 2 1 30%;\n}');
    expect(r.html).toContain('<div class="item item-2">2</div>');
    expect(r.html).toContain('<div class="item">1</div>');
    expect(r.items[1].style['flex']).toBe('2 1 30%');
    expect(r.items[0].style).toEqual({});
  });
  it('basis o grow non validi, anche nelle eccezioni', () => {
    expect(generate({ ...flex, item: { grow: 0, shrink: 1, basis: 'url(x)' } })).toEqual({ ok: false, error: 'basis' });
    expect(generate({ ...flex, item: { grow: -1, shrink: 1, basis: 'auto' } })).toEqual({ ok: false, error: 'grow' });
    expect(generate({ ...flex, overrides: { 1: { grow: 0, shrink: 1, basis: '10' } } })).toEqual({ ok: false, error: 'basis' });
  });
  it('le opzioni Grid non finiscono nel codice Flex', () => {
    expect(ok({ ...flex, justifyItems: 'center', areas: 'a b' }).css).not.toMatch(/grid|justify-items/);
  });
});

describe('css-layout-generator: predefiniti', () => {
  it('le opzioni predefinite generano senza errori', () => {
    expect(generate(DEFAULT_OPTIONS).ok).toBe(true);
  });
});

describe('css-layout-generator: difetti corretti', () => {
  it('un campo vuoto (anche mentre si scrive «0.») non diventa il minimo', () => {
    expect(fieldNumber('', 1, 24, 6, true)).toBe(6);
    expect(fieldNumber('0.5', 0, 100, 1)).toBe(0.5);
    expect(fieldNumber('2.6', 1, 24, 6, true)).toBe(3);
    expect(fieldNumber('99', 1, 24, 6, true)).toBe(24);
  });
  it('nomi di area riservati da CSS', () => {
    for (const name of ['auto', 'span', 'inherit']) expect(parseAreas(`a ${name}`)).toEqual({ ok: false, error: 'areasName' });
  });
  it('template: niente commenti, nomi di linea ammessi', () => {
    expect(isValidTemplate('1fr /* 2fr')).toBe(false);
    expect(isValidTemplate('[inizio] 1fr [fine]')).toBe(true);
    expect(isValidTemplate('[a 1fr')).toBe(false);
    expect(isValidTemplate('[[a]] 1fr')).toBe(false);
  });
  it('template che il browser non accetta: errore', () => {
    const o: Partial<Options> = { cols: { mode: 'template', count: 1, template: 'pippo' } };
    expect(generate(o, () => false)).toEqual({ ok: false, error: 'cols' });
    expect(generate(o, () => true).ok).toBe(true);
  });
  it('le eccezioni Flex passano nel link', () => {
    const ov = { 2: { grow: 3, shrink: 1, basis: 'auto' }, 4: { grow: 0.5, shrink: 0, basis: '10.5rem' } };
    expect(decodeOverrides(encodeOverrides(ov))).toEqual(ov);
    expect(decodeOverrides('99:1,1,auto;1:1,1,url(x);x')).toEqual({});
  });
});
