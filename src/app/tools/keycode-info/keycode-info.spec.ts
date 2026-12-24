// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { HISTORY_MAX, addToHistory, combo, describeKey, infoJson, jsString, keyLabel, locationName, snippets, type HistoryRow, type KeyEventLike } from './keycode-info';

const ev = (over: Partial<KeyEventLike> = {}): KeyEventLike => ({
  key: 'a', code: 'KeyA', keyCode: 65, which: 65, location: 0,
  ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, repeat: false, isComposing: false,
  ...over,
});

describe('describeKey', () => {
  it('copia i campi e legge lo stato dei modificatori', () => {
    const info = describeKey(ev({ ctrlKey: true, getModifierState: (n) => n === 'CapsLock' }));
    expect(info).toMatchObject({ key: 'a', code: 'KeyA', keyCode: 65, ctrl: true, shift: false, capsLock: true, numLock: false, altGraph: false });
  });
  it('senza getModifierState i blocchi risultano spenti', () => {
    expect(describeKey(ev()).capsLock).toBe(false);
  });
});

describe('location', () => {
  it('valori di UI Events', () => {
    expect([0, 1, 2, 3].map(locationName)).toEqual(['standard', 'left', 'right', 'numpad']);
    expect(locationName(9)).toBe('standard');
  });
});

describe('combo ed etichette', () => {
  it('ordina i modificatori', () => {
    expect(combo(describeKey(ev({ key: 'A', ctrlKey: true, shiftKey: true, altKey: true, metaKey: true })))).toBe('Ctrl+Alt+Shift+Meta+A');
  });
  it('un modificatore da solo non si ripete', () => {
    expect(combo(describeKey(ev({ key: 'Shift', shiftKey: true })))).toBe('Shift');
    expect(combo(describeKey(ev({ key: 'Shift', shiftKey: true, ctrlKey: true })))).toBe('Ctrl+Shift');
  });
  it('lo spazio ha un nome', () => {
    expect(keyLabel(' ')).toBe('Space');
    expect(keyLabel('Enter')).toBe('Enter');
  });
});

describe('snippets', () => {
  it('condizioni con key, code e sintassi Angular', () => {
    const [k, c, a] = snippets(describeKey(ev({ key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true })));
    expect(k.text).toContain("if (e.ctrlKey && e.shiftKey && e.key === 'S') {");
    expect(c.text).toContain("e.code === 'KeyS'");
    expect(a.text).toBe('(keydown.control.shift.s)="onKey($event)"');
  });
  it('spazio, punto, apice e barra rovesciata', () => {
    expect(snippets(describeKey(ev({ key: ' ', code: 'Space' })))[2].text).toContain('(keydown.space)');
    expect(snippets(describeKey(ev({ key: '.', code: 'Period' })))[2].text).toContain('(keydown.dot)');
    expect(jsString("'")).toBe("'\\''");
    expect(jsString('\\')).toBe("'\\\\'");
  });
  it('tastiera virtuale senza code né nome: solo la versione con key', () => {
    expect(snippets(describeKey(ev({ key: 'Unidentified', code: '', keyCode: 229 }))).map((s) => s.id)).toEqual(['key']);
  });
  it('il JSON si rilegge', () => {
    expect(JSON.parse(infoJson(describeKey(ev())))).toMatchObject({ key: 'a', keyCode: 65 });
  });
});

describe('cronologia', () => {
  it('più recente in testa, numerazione continua e limite', () => {
    let rows: HistoryRow[] = [];
    for (let i = 0; i < HISTORY_MAX + 3; i++) rows = addToHistory(rows, describeKey(ev()));
    expect(rows).toHaveLength(HISTORY_MAX);
    expect(rows[0].n).toBe(HISTORY_MAX + 3);
  });
  it('ignora le ripetizioni', () => {
    const rows = addToHistory([], describeKey(ev()));
    expect(addToHistory(rows, describeKey(ev({ repeat: true })))).toHaveLength(1);
  });
});
