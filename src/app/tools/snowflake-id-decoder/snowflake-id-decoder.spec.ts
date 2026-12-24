// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  type Kind, type Platform, type SnowflakeOptions, decode, detect, firstId, parseDate, splitIds,
} from './snowflake-id-decoder';

const options = (platform: Platform = 'discord', epoch = 0, shift = 22): SnowflakeOptions => ({ platform, epoch, shift });
const ok = (input: string, kind: Kind = 'auto', o = options()) => {
  const r = decode(input, kind, o);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};
const parts = (input: string, o = options()) => Object.fromEntries(ok(input, 'auto', o).parts.map((p) => [p.name, p.value]));
const error = (input: string, kind: Kind = 'auto', o = options()) => {
  const r = decode(input, kind, o);
  return r.ok ? 'ok' : r.error;
};

describe('Snowflake', () => {
  it('Discord: esempio della documentazione', () => {
    expect(ok('175928847299117063').iso).toBe('2016-04-30T11:18:25.796Z');
    expect(parts('175928847299117063')).toEqual({ worker: '1', process: '0', increment: '7' });
  });
  it('X: esempio di Wikipedia', () => {
    const o = options('twitter');
    expect(ok('1541815603606036480', 'auto', o).iso).toBe('2022-06-28T16:07:40.105Z');
    // macchina 378 = data center 11, worker 26
    expect(parts('1541815603606036480', o)).toEqual({ datacenter: '11', worker: '26', sequence: '0' });
  });
  it('Instagram: 41 bit di tempo, 13 di shard, 10 di sequenza', () => {
    const id = ((1000n << 23n) | (1341n << 10n) | 905n).toString();
    expect(ok(id, 'auto', options('instagram')).ms).toBe(1314220022721);
    expect(parts(id, options('instagram'))).toEqual({ shard: '1341', sequence: '905' });
  });
  it('epoca e scorrimento propri', () => {
    expect(parts(String((5n << 22n) | (3n << 12n) | 2n), options('custom'))).toEqual({ machine: '3', sequence: '2' });
    const d = ok(String((5n << 16n) | 9n), 'auto', options('custom', 1000, 16));
    expect(d.ms).toBe(1005);
    expect(d.parts).toEqual([{ name: 'low', value: '9' }]);
  });
  it('rifiuta i valori oltre 64 bit e le date impossibili', () => {
    expect(error('18446744073709551616')).toBe('snowflake');
    expect(error('12a', 'snowflake')).toBe('snowflake');
    expect(error('18446744073709551615', 'auto', options('custom', 0, 1))).toBe('date');
  });
  it('primo ID di un istante', () => {
    expect(firstId(1462015105796, options())).toBe(((175928847299117063n >> 22n) << 22n).toString());
    expect(firstId(0, options())).toBeNull();
    expect(firstId(8e15, options())).toBeNull();
  });
});

describe('UUID (vettori di RFC 9562)', () => {
  const when = '2022-02-22T19:22:22.000';
  it('versione 1', () => {
    const d = ok('C232AB00-9414-11EC-B3C8-9F6BDECED846');
    expect(d.iso).toBe(when + '0000Z');
    expect(d.version).toBe(1);
    expect(parts('C232AB00-9414-11EC-B3C8-9F6BDECED846')).toMatchObject({ clockSeq: '13256', node: '9f:6b:de:ce:d8:46', nodeType: 'random' });
  });
  it('versione 6', () => {
    expect(ok('1EC9414C-232A-6B00-B3C8-9F6BDECED846').iso).toBe(when + '0000Z');
  });
  it('versione 7, anche senza trattini o come URN', () => {
    for (const id of ['017F22E2-79B0-7CC3-98C4-DC0C0C07398F', '017f22e279b07cc398c4dc0c0c07398f', 'urn:uuid:017F22E2-79B0-7CC3-98C4-DC0C0C07398F', '{017F22E2-79B0-7CC3-98C4-DC0C0C07398F}']) {
      expect(ok(id).ms).toBe(1645557742000);
    }
    expect(parts('017F22E2-79B0-7CC3-98C4-DC0C0C07398F')).toMatchObject({ randA: '0xcc3', randB: '0x18c4dc0c0c07398f' });
  });
  it('versioni senza data e varianti diverse', () => {
    expect(ok('919108f7-52d1-4320-9bac-f847db4148a8').ms).toBeNull();
    const nil = ok('00000000-0000-0000-0000-000000000000');
    expect([nil.ms, nil.version]).toEqual([null, undefined]);
    expect(error('017F22E2-79B0-7CC3-98C4', 'uuid')).toBe('uuid');
  });
  it('data precedente al 1970', () => {
    expect(ok('00000000-0000-1000-8000-000000000000').iso).toBe('1582-10-15T00:00:00.0000000Z');
  });
});

describe('ULID e ObjectId', () => {
  it('ULID: esempio della libreria di riferimento', () => {
    expect(ok('01ARYZ6S41TSV4RRFFQ69G5FAV').ms).toBe(1469918176385);
    expect(ok('o1aryz6s4itsv4rrffq69g5fav', 'ulid').ms).toBe(1469918176385);
  });
  it('ULID: limiti', () => {
    expect(ok('7ZZZZZZZZZZZZZZZZZZZZZZZZZ').ms).toBe(281474976710655);
    expect(error('8ZZZZZZZZZZZZZZZZZZZZZZZZZ', 'ulid')).toBe('ulid');
    expect(error('01ARYZ6S41TSV4RRFFQ69G5FAU', 'ulid')).toBe('ulid');
  });
  it('ObjectId', () => {
    expect(ok('507f1f77bcf86cd799439011').iso).toBe('2012-10-17T21:13:27.000Z');
    expect(parts('507f1f77bcf86cd799439011')).toEqual({ random: '0xbcf86cd799', counter: '4427793' });
    expect(error('507f1f77', 'objectid')).toBe('objectid');
  });
});

describe('ingresso', () => {
  it('riconosce il formato', () => {
    expect(detect('123456789012345678901234')).toBe('objectid');
    expect(detect('ciao')).toBeNull();
    expect(error('ciao')).toBe('unknown');
  });
  it('divide un elenco', () => {
    expect(splitIds(' "1", 2;\n3\t4 ')).toEqual(['1', '2', '3', '4']);
  });
  it('legge le date', () => {
    expect(parseDate('2016-04-30T11:18:25.796Z')).toBe(1462015105796);
    expect(parseDate('2016-04-30 13:18:25.796+02:00')).toBe(1462015105796);
    expect(parseDate('1462015105796')).toBe(1462015105796);
    expect(parseDate('2024-01-01')).toBe(Date.UTC(2024, 0, 1));
    for (const bad of ['', '2023-02-29', '2024-13-01', '20240101', '2024-01-01 24:00', 'ieri']) expect(parseDate(bad)).toBeNull();
  });
});
