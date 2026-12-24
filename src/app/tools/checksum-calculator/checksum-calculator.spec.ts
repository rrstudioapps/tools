// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  CHECK_IDS, MAX_NUMBER, checkNumber, createSums, matching, parseHex, sumBytes,
  type CheckId, type CheckReport, type SumId,
} from './checksum-calculator';

const enc = (s: string): Uint8Array => new TextEncoder().encode(s);
const report = (id: CheckId, n: string): CheckReport => {
  const r = checkNumber(id, n);
  if (!r.ok) throw new Error(r.error);
  return r.report;
};

describe('somme di controllo', () => {
  it('valori «check» del catalogo CRC per 123456789', () => {
    const want: Partial<Record<SumId, string>> = {
      'crc8-smbus': 'F4', 'crc8-maxim': 'A1', 'crc16-arc': 'BB3D', 'crc16-modbus': '4B37', 'crc16-ibm3740': '29B1',
      'crc16-xmodem': '31C3', 'crc16-kermit': '2189', 'crc16-x25': '906E', crc32: 'CBF43926', 'crc32-bzip2': 'FC891918',
      'crc32-mpeg2': '0376E6E7', crc32c: 'E3069283', 'crc64-xz': '995DC9BBDF1939FA', 'crc64-ecma': '6C40DF5F0B497347',
      adler32: '091E01DE',
    };
    expect(sumBytes(enc('123456789'))).toMatchObject(want);
  });

  it('Adler-32 e Fletcher con gli esempi pubblicati', () => {
    expect(sumBytes(enc('Wikipedia')).adler32).toBe('11E60398');
    expect(sumBytes(enc('abcde'))).toMatchObject({ fletcher16: 'C8F0', fletcher32: 'F04FC729', fletcher64: 'C8C6C527646362C6' });
    expect(sumBytes(enc('abcdef'))).toMatchObject({ fletcher16: '2057', fletcher32: '56502D2A', fletcher64: 'C8C72B276463C8C6' });
    expect(sumBytes(enc('abcdefgh'))).toMatchObject({ fletcher16: '0627', fletcher32: 'EBE19591', fletcher64: '312E2B28CCCAC8C6' });
  });

  it('a pezzi dà lo stesso risultato che tutto insieme', () => {
    const data = new Uint8Array(20_000).map((_, i) => (i * 31 + 7) & 0xff);
    const s = createSums();
    for (let i = 0; i < data.length; i += 4097) s.update(data.subarray(i, i + 4097));
    expect(s.result()).toEqual(sumBytes(data));
  });

  it('vuoto', () => {
    expect(sumBytes(new Uint8Array())).toMatchObject({ crc32: '00000000', adler32: '00000001', fletcher16: '0000' });
  });

  it('esadecimale', () => {
    expect(parseHex('0x31, 0x32:33-3435')).toEqual(enc('12345'));
    expect(parseHex('  ')).toEqual(new Uint8Array());
    expect(parseHex('123')).toBeNull();
    expect(parseHex('zz')).toBeNull();
    expect(parseHex('1 2')).toBeNull();
  });

  it('confronto col valore atteso', () => {
    const r = sumBytes(enc('123456789'));
    expect(matching(' 0xcbf43926 ', r)).toEqual(['crc32']);
    expect(matching('', r)).toEqual([]);
    expect(matching('00', r)).toEqual([]);
  });
});

describe('cifre di controllo', () => {
  it('Luhn', () => {
    expect(report('luhn', '7992739871').digit).toBe('3');
    expect(report('luhn', '79927398713').valid).toBe(true);
    expect(report('luhn', '7992 7398-710').valid).toBe(false);
  });

  it('Verhoeff', () => {
    expect(report('verhoeff', '236').digit).toBe('3');
    expect(report('verhoeff', '2363').valid).toBe(true);
    expect(report('verhoeff', '12345').digit).toBe('1');
  });

  it('Damm', () => {
    expect(report('damm', '572').digit).toBe('4');
    expect(report('damm', '5724').valid).toBe(true);
    expect(report('damm', '5274').valid).toBe(false);
  });

  it('gli algoritmi vedono ogni cifra sbagliata', () => {
    for (const id of ['luhn', 'verhoeff', 'damm'] as const) {
      const full = '80416372' + report(id, '80416372').digit;
      for (let i = 0; i < full.length; i++) {
        for (let d = 0; d < 10; d++) {
          if (String(d) === full[i]) continue;
          expect(report(id, full.slice(0, i) + d + full.slice(i + 1)).valid, `${id} ${i} ${d}`).toBe(false);
        }
      }
    }
  });

  it('ISO 7064 MOD 97-10, anche con lettere (LEI)', () => {
    expect(report('mod97', '794').digit).toBe('44');
    expect(report('mod97', '79444').valid).toBe(true);
    expect(report('mod97', '529900T8BM49AURSDO55').valid).toBe(true);
    expect(report('mod97', '529900T8BM49AURSDO').digit).toBe('55');
    expect(report('mod97', 'ABCD').valid).toBeNull();
  });

  it('EAN, UPC e GTIN', () => {
    expect(report('ean', '400638133393').digit).toBe('1');
    expect(report('ean', '4006381333931').valid).toBe(true);
    expect(report('ean', '03600029145').digit).toBe('2');
    expect(report('ean', '7351353').digit).toBe('7');
    expect(report('ean', '73513537').valid).toBe(true);
    expect(report('ean', '12345')).toMatchObject({ valid: null, digit: null });
  });

  it('errori', () => {
    for (const id of CHECK_IDS) expect(checkNumber(id, ' - ')).toEqual({ ok: false, error: 'empty' });
    expect(checkNumber('luhn', '12a')).toEqual({ ok: false, error: 'chars' });
    expect(checkNumber('mod97', '12_')).toEqual({ ok: false, error: 'chars' });
    expect(checkNumber('luhn', '1'.repeat(MAX_NUMBER + 1))).toEqual({ ok: false, error: 'tooLong' });
    expect(report('luhn', '5').valid).toBeNull();
  });
});
