// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  type Def, type Field, fieldValue, flagState, generateCode, operate, parseDefs, parseInteger, parseValue,
  setField, toBinary, toHex, toSigned, toggleFlag, unknownBits,
} from './bit-flags';

const defs = (text: string, width: 8 | 16 | 32 | 64 = 32): Def[] => {
  const r = parseDefs(text, width);
  if (!r.ok) throw new Error(`${r.error} riga ${r.line}`);
  return r.defs;
};
const error = (text: string, width: 8 | 16 | 32 | 64 = 8) => {
  const r = parseDefs(text, width);
  return r.ok ? 'ok' : `${r.error}:${r.line}`;
};

describe('numeri', () => {
  it('legge le basi e il separatore', () => {
    expect(parseInteger('0xFF')).toBe(255n);
    expect(parseInteger('0b1010_1010')).toBe(170n);
    expect(parseInteger('0o755')).toBe(493n);
    expect(parseInteger('-1')).toBe(-1n);
    expect(parseInteger('1_000')).toBe(1000n);
    for (const bad of ['', '1__0', '_1', '12a', '1.5', '0x']) expect(parseInteger(bad)).toBeNull();
  });
  it('limita il valore alla larghezza', () => {
    expect(parseValue('255', 8)).toBe(255n);
    expect(parseValue('256', 8)).toBeNull();
    expect(parseValue('-1', 8)).toBe(255n);
    expect(parseValue('-128', 8)).toBe(128n);
    expect(parseValue('-129', 8)).toBeNull();
    expect(parseValue('0xFFFFFFFFFFFFFFFF', 64)).toBe(18446744073709551615n);
    expect(toSigned(255n, 8)).toBe(-1n);
    expect(toSigned(127n, 8)).toBe(127n);
  });
  it('formatta', () => {
    expect(toHex(5n, 16)).toBe('0x0005');
    expect(toBinary(5n, 8)).toBe('0000 0101');
  });
});

describe('definizioni', () => {
  it('assegna i bit e accetta tutte le forme', () => {
    const d = defs('# permessi\nREAD\nWRITE,\n\nEXEC = 1 << 4 // alto\nRW = READ | WRITE\nNONE = 0\nNEXT\nMODE : 3\nTOP : 2 @ 30');
    expect(d.map((x) => [x.name, x.mask])).toEqual([
      ['READ', 1n], ['WRITE', 2n], ['EXEC', 16n], ['RW', 3n], ['NONE', 0n], ['NEXT', 32n],
      ['MODE', 0x1c0n], ['TOP', 0xc0000000n],
    ]);
  });
  it('accetta lo stile C', () => {
    expect(defs('A = (1U << 0);\nB = (1ULL << 63)', 64)[1].mask).toBe(1n << 63n);
    expect(defs('A\nB\nC = (A | B)')[2].mask).toBe(3n);
  });
  it('segnala gli errori con la riga', () => {
    expect(error('A\n1B')).toBe('syntax:2');
    expect(error('A = 1 +')).toBe('syntax:1');
    expect(error('A\nA')).toBe('duplicate:2');
    expect(error('M : 2\nM_MASK')).toBe('duplicate:2');
    expect(error('A = 256')).toBe('range:1');
    expect(error('A = 1 << 8')).toBe('range:1');
    expect(error('A = 0x80\nB')).toBe('range:2');
    expect(error('M : 9')).toBe('range:1');
    expect(error('M : 0')).toBe('range:1');
    expect(error('A = B')).toBe('ref:1');
    expect(error(Array.from({ length: 129 }, (_, i) => `F${i} = 1`).join('\n'))).toBe('tooMany:129');
  });
});

describe('flag e campi', () => {
  it('stato, inversione e bit senza nome', () => {
    expect(flagState(1n, 3n)).toBe('partial');
    expect(flagState(3n, 3n)).toBe('on');
    expect(flagState(4n, 3n)).toBe('off');
    expect(flagState(0n, 0n)).toBe('on');
    expect(flagState(1n, 0n)).toBe('off');
    expect(toggleFlag(1n, 3n)).toBe(3n);
    expect(toggleFlag(7n, 3n)).toBe(4n);
    expect(unknownBits(0xf0n, defs('A = 0x10', 8))).toBe(0xe0n);
  });
  it('legge e scrive un campo', () => {
    const f = defs('MODE : 3 @ 4', 8)[0] as Field;
    expect(fieldValue(0xd0n, f)).toBe(5n);
    expect(setField(0x01n, f, 7n)).toBe(0x71n);
    expect(setField(0n, f, 8n)).toBeNull();
    expect(setField(0n, f, -1n)).toBeNull();
  });
});

describe('operazioni', () => {
  it('logiche', () => {
    expect(operate('and', 12n, 10n, 8)).toBe(8n);
    expect(operate('or', 12n, 10n, 8)).toBe(14n);
    expect(operate('xor', 12n, 10n, 8)).toBe(6n);
    expect(operate('andnot', 12n, 10n, 8)).toBe(4n);
    expect(operate('not', 1n, 0n, 8)).toBe(254n);
  });
  it('scorrimenti e rotazioni', () => {
    expect(operate('shl', 0x81n, 1n, 8)).toBe(2n);
    expect(operate('shr', 0x81n, 1n, 8)).toBe(0x40n);
    expect(operate('sar', 0x81n, 1n, 8)).toBe(0xc0n);
    expect(operate('rol', 0x81n, 1n, 8)).toBe(3n);
    expect(operate('ror', 0x81n, 1n, 8)).toBe(0xc0n);
    expect(operate('rol', 0x81n, 8n, 8)).toBe(0x81n);
    expect(operate('shl', 1n, 8n, 8)).toBe(0n);
    expect(operate('shl', 1n, 9n, 8)).toBeNull();
  });
});

describe('codice', () => {
  const d = defs('READ\nMODE : 2');
  it('genera le costanti', () => {
    expect(generateCode('c', d, 32)).toBe('#define READ 0x1U\n#define MODE_MASK 0x6U\n#define MODE_SHIFT 1');
    expect(generateCode('typescript', d, 32)).toBe('export const READ = 0x1;\nexport const MODE_MASK = 0x6;\nexport const MODE_SHIFT = 1;');
    expect(generateCode('rust', d, 16)).toContain('pub const MODE_MASK: u16 = 0x6;');
    expect(generateCode('csharp', d, 8)).toContain('public enum Flags : byte');
    expect(generateCode('csharp', d, 8)).toContain('public const int MODE_SHIFT = 1;');
    expect(generateCode('python', d, 32)).toContain('class Flags(IntFlag):\n    READ = 0x1\n    MODE_MASK = 0x6');
  });
  it('usa BigInt in TypeScript dal bit 31', () => {
    expect(generateCode('typescript', defs('HIGH = 1 << 31'), 32)).toBe('export const HIGH = 0x80000000n;');
  });
});
