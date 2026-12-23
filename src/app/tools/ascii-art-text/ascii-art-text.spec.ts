// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { describe, expect, it } from 'vitest';
import { validateState } from '../../shared/share-state';
import { FONTS, FONT_IDS } from './ascii-art-text.fonts';
import { DEFAULT_OPTIONS, clampSpacing, clampWidth, cleanFill, normalizeChar, pngLayout, renderArt, type ArtOptions } from './ascii-art-text';
import { SHARE_SCHEMA } from './ascii-art-text.share';

const opts = (o: Partial<ArtOptions> = {}): ArtOptions => ({ ...DEFAULT_OPTIONS, fill: '#', ...o });
const width = (s: string): number => Math.max(0, ...s.split('\n').map((l) => l.length));

describe('font', () => {
  it('ogni glifo ha righe della stessa larghezza e l\'altezza del font', () => {
    for (const id of FONT_IDS) {
      const f = FONTS[id];
      for (const [ch, rows] of Object.entries(f.glyphs)) {
        expect(rows, `${id} ${ch}`).toHaveLength(f.height);
        expect(new Set(rows.map((r) => r.length)).size, `${id} ${ch} larghezze`).toBe(1);
        expect(rows.every((r) => /^[# ]*$/.test(r)), `${id} ${ch} caratteri`).toBe(true);
      }
    }
  });
  it('lettere, cifre e punteggiatura di base sono presenti nei tre font', () => {
    const need = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,!?-_:\'()+=/';
    for (const id of FONT_IDS) for (const ch of need) expect(FONTS[id].glyphs[ch], `${id} ${ch}`).toBeDefined();
  });
});

describe('rendering', () => {
  it('block: la lettera I è alta 5 righe e usa il riempimento', () => {
    const r = renderArt('I', opts());
    expect(r.rows).toBe(5);
    expect(r.text.split('\n')[0]).toBe('##########');
    expect(r.unsupported).toEqual([]);
  });
  it('small: 3 righe e minuscole uguali alle maiuscole', () => {
    const a = renderArt('hi', opts({ font: 'small' }));
    expect(a.rows).toBe(3);
    expect(a.text).toBe(renderArt('HI', opts({ font: 'small' })).text);
    expect(a.text.split('\n')[0]).toBe('# # ###');
  });
  it('slant: le righe in alto sono spostate a destra', () => {
    const lines = renderArt('I', opts({ font: 'slant' })).text.split('\n');
    expect(lines).toHaveLength(5);
    const lead = lines.map((l) => l.length - l.trimStart().length);
    expect(lead[0]).toBeGreaterThan(lead[4]);
    expect(lead[4]).toBe(0);
  });
  it('carattere di riempimento a scelta, anche un punto di codice doppio', () => {
    expect(renderArt('I', opts({ fill: '*' })).text.includes('*')).toBe(true);
    expect(renderArt('I', opts({ fill: '😀x' })).text.startsWith('😀')).toBe(true);
    expect(cleanFill('')).toBe('█');
    expect(cleanFill('  ')).toBe('█');
    expect(cleanFill('ab')).toBe('a');
  });
  it('accenti e minuscole', () => {
    expect(normalizeChar('è')).toBe('E');
    expect(renderArt('àèì', opts()).unsupported).toEqual([]);
    expect(renderArt('àèì', opts()).text).toBe(renderArt('AEI', opts()).text);
  });
  it('spaziatura fra le lettere', () => {
    const w0 = width(renderArt('II', opts({ spacing: 0 })).text);
    const w3 = width(renderArt('II', opts({ spacing: 3 })).text);
    expect(w3 - w0).toBe(3);
  });
});

describe('caratteri non supportati', () => {
  it('sono elencati senza doppioni e saltati', () => {
    const r = renderArt('A@B@€C', opts({ font: 'small' }));
    expect(r.unsupported).toEqual(['@', '€']);
    expect(r.text).toBe(renderArt('ABC', opts({ font: 'small' })).text);
  });
  it('solo caratteri non supportati: testo vuoto', () => {
    const r = renderArt('€€', opts());
    expect(r.text).toBe('');
    expect(r.rows).toBe(0);
    expect(r.unsupported).toEqual(['€']);
  });
  it('testo vuoto', () => {
    expect(renderArt('', opts())).toMatchObject({ text: '', rows: 0, columns: 0 });
  });
});

describe('larghezza massima e a capo', () => {
  it('manda a capo sulle parole', () => {
    const r = renderArt('AA BB CC', opts({ font: 'small', width: 20 }));
    // ogni parola in small misura 7 colonne: due parole + spazio stanno in 20 colonne, tre no
    expect(r.rows).toBe(3 + 1 + 3);
    expect(width(r.text)).toBeLessThanOrEqual(20);
  });
  it('spezza una parola più larga della riga', () => {
    const r = renderArt('AAAAAAAAAA', opts({ font: 'small', width: 20 }));
    expect(r.rows).toBeGreaterThan(3);
    expect(width(r.text)).toBeLessThanOrEqual(20);
  });
  it('mai oltre il limite, con testi lunghi e ogni font', () => {
    for (const font of FONT_IDS) {
      const r = renderArt('The quick brown fox jumps over the lazy dog 0123456789', opts({ font, width: 40 }));
      expect(width(r.text)).toBeLessThanOrEqual(40);
    }
  });
  it('gli a capo del testo producono righe separate', () => {
    const r = renderArt('A\nB', opts({ font: 'small' }));
    expect(r.rows).toBe(3 + 1 + 3);
    expect(renderArt('A\n', opts({ font: 'small' })).rows).toBe(3);
  });
  it('la larghezza è limitata a 20-300', () => {
    expect(clampWidth(5)).toBe(20);
    expect(clampWidth(9999)).toBe(300);
    expect(clampWidth('abc')).toBe(80);
    expect(clampSpacing(9)).toBe(3);
    expect(clampSpacing(-1)).toBe(0);
  });
});

describe('allineamento', () => {
  const t = 'II\nI';
  const lines = (a: ArtOptions['align']): string[] => renderArt(t, opts({ font: 'small', align: a })).text.split('\n');
  it('a sinistra', () => {
    expect(lines('left')[4]).toBe('###');
  });
  it('al centro e a destra', () => {
    // «II» è larga 7 colonne, «I» 3
    expect(lines('right')[4]).toBe('    ###');
    expect(lines('center')[4]).toBe('  ###');
  });
});

describe('allineamento delle lettere', () => {
  it('a destra e al centro la lettera non si deforma (tutte le righe si spostano uguale)', () => {
    const left = renderArt('L', opts({ font: 'small' })).text;
    expect(renderArt('L', opts({ font: 'small', align: 'right' })).text).toBe(left);
    expect(renderArt('L', opts({ font: 'small', align: 'center' })).text).toBe(left);
    const two = renderArt('TT\nL', opts({ font: 'small', align: 'right' })).text.split('\n');
    expect(two.slice(4)).toEqual(['    #', '    #', '    ###']);
  });
  it('campo vuoto: resta il valore precedente, non il minimo', () => {
    expect(clampWidth('', 120)).toBe(120);
    expect(clampWidth('  ', 120)).toBe(120);
    expect(clampSpacing('', 2)).toBe(2);
  });
});

describe('PNG e condivisione', () => {
  it('dimensioni del PNG e riduzione per tele enormi', () => {
    expect(pngLayout(10, 5, 8, 16, 4)).toEqual({ w: 88, h: 88, scale: 1 });
    const big = pngLayout(3000, 10, 10, 20, 0);
    expect(big.w).toBeLessThanOrEqual(16000);
    expect(big.scale).toBeLessThan(1);
    expect(pngLayout(0, 0, 8, 16, 0).w).toBe(1);
  });
  it('link: testo lungo scartato, valori validi accettati', () => {
    expect(validateState(SHARE_SCHEMA, { text: 'Hi', font: 'slant', width: 60 })).toMatchObject({ text: 'Hi', font: 'slant', width: 60 });
    expect(validateState(SHARE_SCHEMA, { text: 'x'.repeat(501) })).toBeNull();
    expect(validateState(SHARE_SCHEMA, { font: 'figlet' })).toBeNull();
  });
});
