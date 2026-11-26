// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MASK, buildReport, compareEnv, displayValue, parseEnv } from './env-diff';

const vals = (src: string): Record<string, string> =>
  Object.fromEntries([...parseEnv(src).entries].map(([k, e]) => [k, e.value]));

describe('parseEnv', () => {
  it('legge chiavi semplici, ignora commenti e righe vuote', () => {
    expect(vals('# commento\n\nA=1\n; altro\n! ancora\nB = due  \n')).toEqual({ A: '1', B: 'due' });
  });
  it('gestisce export, BOM e fine riga CRLF', () => {
    expect(vals('\ufeffexport A=1\r\nexport   B="x"\r\n')).toEqual({ A: '1', B: 'x' });
  });
  it('virgolette doppie con escape, singole e backtick letterali', () => {
    expect(vals('A="a\\nb \\"q\\""\nB=\'a\\nb\'\nC=`x y`')).toEqual({ A: 'a\nb "q"', B: 'a\\nb', C: 'x y' });
  });
  it('commento a fine riga solo dopo uno spazio (non dentro URL o virgolette)', () => {
    expect(vals('A=val # nota\nB=http://x/#frag\nC="a # b" # fuori\nD=#solo')).toEqual({ A: 'val', B: 'http://x/#frag', C: 'a # b', D: '#solo' });
  });
  it('valori multilinea tra virgolette', () => {
    const p = parseEnv('KEY="riga1\nriga2\n# non commento"\nNEXT=ok');
    expect(p.entries.get('KEY')!.value).toBe('riga1\nriga2\n# non commento');
    expect(p.entries.get('NEXT')!.line).toBe(4);
    expect(p.issues).toEqual([]);
  });
  it('virgolette mai chiuse: segnalate, il resto del file viene letto lo stesso', () => {
    const p = parseEnv('A="aperta\nB=2');
    expect(p.issues).toEqual([{ line: 1, text: 'A="aperta', reason: 'unterminated' }]);
    expect(p.entries.get('B')!.value).toBe('2');
  });
  it('il valore può contenere = e :; separatore due punti per .properties', () => {
    expect(vals('URL=postgres://u:p@h/db?a=b\nkey: valore\nhost.name = srv')).toEqual({ URL: 'postgres://u:p@h/db?a=b', key: 'valore', 'host.name': 'srv' });
  });
  it('sezioni ini aggiungono il prefisso', () => {
    expect(vals('top=1\n[db]\nhost=x\n[ ]\nlast=2')).toEqual({ top: '1', 'db.host': 'x', last: '2' });
  });
  it('valore vuoto è valido; righe senza separatore sono segnalate', () => {
    const p = parseEnv('A=\nsolo testo\n=senzachiave');
    expect(p.entries.get('A')!.value).toBe('');
    expect(p.issues.map((i) => i.line)).toEqual([2, 3]);
  });
  it('chiavi duplicate: vale l\'ultima e sono segnalate con le righe', () => {
    const p = parseEnv('A=1\nB=2\nA=3\nA=4');
    expect(p.entries.get('A')!.value).toBe('4');
    expect(p.duplicates).toEqual([{ key: 'A', lines: [1, 3, 4] }]);
  });
  it('testo vuoto', () => {
    const p = parseEnv('');
    expect(p.entries.size).toBe(0);
    expect(p.issues).toEqual([]);
  });
});

describe('compareEnv', () => {
  const a = parseEnv('SAME=1\nCHG=old\nGONE=x\nWS=a  b').entries;
  const b = parseEnv('SAME=1\nCHG=new\nNEW=y\nWS= a b ').entries;
  it('classifica aggiunte, rimosse, cambiate, uguali', () => {
    const r = compareEnv(a, b, { ignoreWhitespace: false });
    expect(r.counts).toEqual({ added: 1, removed: 1, changed: 2, same: 1 });
    expect(r.rows.map((x) => `${x.key}:${x.status}`)).toEqual(['CHG:changed', 'GONE:removed', 'NEW:added', 'SAME:same', 'WS:changed']);
  });
  it('ignorare gli spazi rende uguali i valori che differiscono solo per spazi', () => {
    const r = compareEnv(a, b, { ignoreWhitespace: true });
    expect(r.rows.find((x) => x.key === 'WS')!.status).toBe('same');
    expect(r.counts.changed).toBe(1);
  });
  it('maiuscole nelle chiavi contano', () => {
    const r = compareEnv(parseEnv('a=1').entries, parseEnv('A=1').entries, { ignoreWhitespace: false });
    expect(r.counts).toMatchObject({ added: 1, removed: 1 });
  });
  it('file vuoti', () => {
    expect(compareEnv(new Map(), new Map(), { ignoreWhitespace: false }).rows).toEqual([]);
  });
});

describe('maschera e report', () => {
  const res = compareEnv(parseEnv('SECRET=abc\nGONE=x\nSAME=1\nEMPTY=').entries, parseEnv('SECRET=xyz\nNEW=segreto\nSAME=1\nEMPTY=').entries, { ignoreWhitespace: false });
  const labels = { added: 'Aggiunte', removed: 'Rimosse', changed: 'Cambiate', same: 'Uguali' };
  it('displayValue maschera con lunghezza fissa e lascia visibile il vuoto', () => {
    expect(displayValue('abc', true)).toBe(MASK);
    expect(displayValue('a-molto-lungo-segreto', true)).toBe(MASK);
    expect(displayValue('', true)).toBe('');
    expect(displayValue('a\nb', false)).toBe('a\\nb');
  });
  it('il report mascherato non contiene nessun valore', () => {
    const t = buildReport(res, { mask: true, labels });
    for (const v of ['abc', 'xyz', 'segreto']) expect(t).not.toContain(v);
    expect(t).toContain('~ SECRET: ' + MASK + ' -> ' + MASK);
    expect(t).toContain('Uguali (2): EMPTY, SAME');
  });
  it('il report in chiaro mostra i valori e salta le sezioni vuote', () => {
    const t = buildReport(res, { mask: false, labels });
    expect(t).toContain('+ NEW=segreto');
    expect(t).toContain('- GONE=x');
    expect(t).toContain('~ SECRET: abc -> xyz');
    expect(buildReport({ rows: [], counts: { added: 0, removed: 0, changed: 0, same: 0 } }, { mask: false, labels })).toBe('');
  });
});
