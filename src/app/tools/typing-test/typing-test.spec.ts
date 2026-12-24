// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_CUSTOM, WORD_COUNT, applyInput, isComplete, newTyping, normalizeTarget, randomText, result, windowStart, worstKeys,
} from './typing-test';

describe('typing-test', () => {
  it('genera testo ripetibile dal seme, senza doppioni di fila', () => {
    const a = randomText('it', 7);
    expect(a).toBe(randomText('it', 7));
    expect(a).not.toBe(randomText('it', 8));
    const ws = a.split(' ');
    expect(ws).toHaveLength(WORD_COUNT);
    expect(ws.some((w, i) => w === ws[i - 1])).toBe(false);
  });

  it('rende digitabile il testo proprio', () => {
    expect(normalizeTarget('  “Ciao”\n\n l’amico — ok…\u200b ')).toBe('"Ciao" l\'amico - ok...');
    expect(normalizeTarget('e\u0301')).toBe('é');
    expect(normalizeTarget(' \t\n ')).toBe('');
    expect(Array.from(normalizeTarget('😀'.repeat(MAX_CUSTOM + 5)))).toHaveLength(MAX_CUSTOM);
  });

  it('conta gli errori anche se corretti e ignora le cancellazioni', () => {
    let s = newTyping('casa');
    s = applyInput(s, 'c');
    s = applyInput(s, 'cs');
    s = applyInput(s, 'c');
    s = applyInput(s, 'ca');
    expect(s.keystrokes).toBe(3);
    expect(s.errors).toBe(1);
    expect(worstKeys(s)).toEqual([{ key: 'a', errors: 1, total: 2 }]);
  });

  it('ignora il testo oltre la fine e segnala il completamento', () => {
    const s = applyInput(newTyping('ab'), 'abcdef');
    expect(s.typed).toEqual(['a', 'b']);
    expect(s.keystrokes).toBe(2);
    expect(isComplete(s)).toBe(true);
    expect(isComplete(newTyping(''))).toBe(false);
  });

  it('accetta apostrofo tipografico e spazio unificatore della tastiera', () => {
    expect(applyInput(newTyping("l' a"), 'l’\u00a0a').errors).toBe(0);
  });

  it('calcola PPM con parola di 5 caratteri', () => {
    const target = 'a'.repeat(100);
    const s = applyInput(newTyping(target), 'a'.repeat(45) + 'bbbbb');
    const r = result(s, 30_000);
    expect(r.wpm).toBe(18); // 45 / 5 / 0,5
    expect(r.raw).toBe(20);
    expect(r.accuracy).toBe(90);
    expect(r.correct).toBe(45);
  });

  it('non inventa velocità sotto un secondo né errori senza battute', () => {
    const r = result(newTyping('abc'), 0);
    expect(r.wpm).toBe(0);
    expect(r.accuracy).toBe(100);
    expect(result(applyInput(newTyping('abc'), 'abc'), 500).wpm).toBe(0);
  });

  it('ordina i tasti sbagliati e li limita', () => {
    let s = newTyping('aabc');
    s = applyInput(s, 'xxxc');
    expect(worstKeys(s).map((k) => k.key)).toEqual(['a', 'b']);
    expect(worstKeys(s, 1)).toHaveLength(1);
  });

  it('sposta la finestra di testo all\'inizio di una parola', () => {
    const t = Array.from('parola '.repeat(100));
    expect(windowStart(t, 0)).toBe(0);
    expect(windowStart(t, 199)).toBe(0);
    const w = windowStart(t, 250);
    expect(t[w - 1]).toBe(' ');
    expect(w).toBeLessThanOrEqual(250);
    expect(windowStart(Array.from('x'.repeat(500)), 250)).toBeLessThanOrEqual(250);
  });
});
