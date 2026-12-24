// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { bytesToBase64 } from '../../shared/base64';
import { decodeTicket, draw, encodeTicket, parseNames, parseRules, santa } from './secret-santa';

/** Sorgente ripetibile per i test. */
const source = (seed = 1) => () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);

/** Forza bruta: tutti gli abbinamenti permessi. */
function all(allowed: boolean[][]): number[][] {
  const out: number[][] = [];
  const walk = (g: number, used: number[]) => {
    if (g === allowed.length) return void out.push(used);
    for (let r = 0; r < allowed.length; r++) if (allowed[g][r] && !used.includes(r)) walk(g + 1, [...used, r]);
  };
  walk(0, []);
  return out;
}

describe('lettura di nomi ed esclusioni', () => {
  it('ripulisce i nomi e rifiuta doppioni, virgole e troppo pochi', () => {
    expect(parseNames(' Anna  Maria \n\nBruno\nCarla')).toEqual({ names: ['Anna Maria', 'Bruno', 'Carla'], error: null });
    expect(parseNames('Anna\nanna\nBruno').error).toEqual({ code: 'duplicate', name: 'anna' });
    expect(parseNames('Anna, Bruno\nCarla\nDora').error).toEqual({ code: 'chars', name: 'Anna, Bruno' });
    expect(parseNames('Anna\nBruno').error).toEqual({ code: 'few' });
    expect(parseNames(Array.from({ length: 101 }, (_, i) => `p${i}`).join('\n')).error).toEqual({ code: 'many' });
    expect(parseNames('x'.repeat(41)).error?.code).toBe('long');
  });

  it('legge coppie, gruppi e sensi unici', () => {
    const names = ['Anna', 'Bruno', 'Carla', 'Dora'];
    const { allowed, error } = parseRules('anna, BRUNO, Carla\nDora > Anna', names);
    expect(error).toBeNull();
    expect(allowed[0]).toEqual([false, false, false, true]);
    expect(allowed[2]).toEqual([false, false, false, true]);
    expect(allowed[3]).toEqual([false, true, true, false]);
  });

  it('segnala le esclusioni sbagliate con la riga', () => {
    const names = ['Anna', 'Bruno', 'Carla'];
    expect(parseRules('Anna', names).error).toEqual({ code: 'rule', line: 1 });
    expect(parseRules('\nAnna > Bruno > Carla', names).error).toEqual({ code: 'rule', line: 2 });
    expect(parseRules('Anna, Zeno', names).error).toEqual({ code: 'unknown', line: 1, name: 'Zeno' });
    expect(parseRules('Anna, anna', names).error).toEqual({ code: 'self', line: 1 });
  });
});

describe('sorteggio', () => {
  it('è possibile esattamente quando lo dice la forza bruta, e rispetta le esclusioni', () => {
    const rnd = source(99);
    for (let t = 0; t < 400; t++) {
      const n = 3 + (rnd() % 4);
      const allowed = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => i !== j && (rnd() >>> 5) % 100 < 60));
      const solutions = all(allowed).map(String);
      const result = draw(allowed, rnd);
      if (solutions.length === 0) expect(result).toBeNull();
      else expect(solutions).toContain(String(result));
    }
  });

  it('può produrre ogni abbinamento permesso', () => {
    const allowed = Array.from({ length: 4 }, (_, i) => Array.from({ length: 4 }, (__, j) => i !== j));
    const rnd = source(5);
    const seen = new Set(Array.from({ length: 600 }, () => String(draw(allowed, rnd))));
    expect(seen.size).toBe(9); // le dismutazioni di 4 elementi
  });

  it('trova l’unica soluzione senza tentativi a caso', () => {
    const n = 100;
    const allowed = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (__, j) => j === (i + 1) % n));
    expect(draw(allowed)).toEqual(Array.from({ length: n }, (_, i) => (i + 1) % n));
  });

  it('spiega perché non si può', () => {
    const names = 'Anna\nBruno\nCarla\nDora';
    expect(santa(names, 'Anna > Bruno\nAnna > Carla\nAnna > Dora')).toEqual({ ok: false, error: { code: 'nobody', name: 'Anna' } });
    expect(santa(names, 'Bruno > Anna\nCarla > Anna\nDora > Anna')).toEqual({ ok: false, error: { code: 'noone', name: 'Anna' } });
    // Anna e Bruno possono regalare solo a Carla
    expect(santa(names, 'Anna, Bruno\nAnna > Dora\nBruno > Dora')).toEqual({ ok: false, error: { code: 'impossible' } });
  });
});

describe('biglietto nel link', () => {
  it('va e torna, anche con accenti ed emoji', () => {
    const t = { from: 'Niccolò', to: 'Zoë 🎁', note: 'Budget 20 €' };
    const hash = encodeTicket(t);
    expect(hash).toMatch(/^#d=[A-Za-z0-9_-]+$/);
    expect(decodeTicket(hash)).toEqual(t);
  });

  it('rifiuta i dati rovinati e ignora gli altri hash', () => {
    expect(decodeTicket('#s=abc')).toBeNull();
    expect(decodeTicket('')).toBeNull();
    const pack = (v: unknown) => '#d=' + bytesToBase64(new TextEncoder().encode(JSON.stringify(v)), true);
    for (const bad of ['#d=', '#d=!!!', '#d=aGVsbG8', pack(['a', 'b']), pack(['a', 1, '']), pack(['', 'b', '']), pack(['a'.repeat(41), 'b', ''])]) {
      expect(decodeTicket(bad)).toBe('invalid');
    }
  });
});
