// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { parseDecimal } from '../../shared/decimal';
import { CONNECTIONS, SIZE_BYTES, SPEED_BITS, bitsPerSecond, durationParts, parseOverhead, sizeInBytes, transferSeconds } from './download-time';

const parse = (s: string) => parseDecimal(s, 'it');

describe('download-time', () => {
  it('usa i prefissi decimali SI e quelli binari IEC', () => {
    expect(SIZE_BYTES.MB).toBe(1_000_000);
    expect(SIZE_BYTES.MiB).toBe(1_048_576);
    expect(SIZE_BYTES.GiB).toBe(1_073_741_824);
    expect(SIZE_BYTES.TiB).toBe(1_099_511_627_776);
  });

  it('distingue bit e byte', () => {
    expect(SPEED_BITS['MB/s']).toBe(8 * SPEED_BITS['Mbit/s']);
    expect(SPEED_BITS['MiB/s']).toBe(8_388_608);
  });

  it('1 GB a 100 Mbit/s richiede 80 secondi', () => {
    expect(transferSeconds(sizeInBytes('1', 'GB', parse)!, bitsPerSecond('100', 'Mbit/s', parse)!, 0)).toBe(80);
  });

  it('la perdita riduce la velocità utile', () => {
    expect(transferSeconds(1e9, 100e6, 20)).toBeCloseTo(100, 9);
  });

  it('accetta la virgola e legge il punto delle migliaia in italiano', () => {
    expect(sizeInBytes('1,5', 'KB', parse)).toBe(1500);
    expect(sizeInBytes('1.500', 'MB', parse)).toBe(1_500_000_000);
  });

  it.each(['', 'x', '0', '-1'])('rifiuta dimensione e velocità «%s»', (text) => {
    expect(sizeInBytes(text, 'MB', parse)).toBeNull();
    expect(bitsPerSecond(text, 'Mbit/s', parse)).toBeNull();
  });

  it('rifiuta i valori fuori scala', () => {
    expect(sizeInBytes('2000000', 'TB', parse)).toBeNull();
    expect(bitsPerSecond('2000000', 'Gbit/s', parse)).toBeNull();
    expect(bitsPerSecond('0,0001', 'kbit/s', parse)).toBeNull();
  });

  it('controlla la perdita', () => {
    expect(parseOverhead('', parse)).toBe(0);
    expect(parseOverhead('5,5', parse)).toBe(5.5);
    expect(parseOverhead('90', parse)).toBe(90);
    expect(parseOverhead('91', parse)).toBeNull();
    expect(parseOverhead('-1', parse)).toBeNull();
  });

  it('scompone le durate', () => {
    expect(durationParts(0.25)).toEqual([{ unit: 's', value: 0.25 }]);
    expect(durationParts(80)).toEqual([{ unit: 'min', value: 1 }, { unit: 's', value: 20 }]);
    expect(durationParts(59.99)).toEqual([{ unit: 'min', value: 1 }]);
    expect(durationParts(90_061)).toEqual([
      { unit: 'd', value: 1 },
      { unit: 'h', value: 1 },
      { unit: 'min', value: 1 },
      { unit: 's', value: 1 },
    ]);
    expect(durationParts(3600)).toEqual([{ unit: 'h', value: 1 }]);
  });

  it('ha le connessioni di riferimento in ordine di velocità', () => {
    const speeds = CONNECTIONS.map((c) => c.bps);
    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
  });
});
