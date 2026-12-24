// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_ENTRIES, MAX_PREFIXES, aggregate, countAddresses, findOverlaps, membership, mergeRanges, parseEntry, parseList, rangeText,
  rangeToCidrs, subtractRanges, touching, type Range, type Version,
} from './subnet-aggregator';

const cidrs = (include: string, exclude = '') => aggregate(parseList(include).entries, parseList(exclude).entries).families.flatMap((f) => f.cidrs);
const q = (s: string) => parseEntry(s)!;

describe('lettura delle voci', () => {
  it('accetta indirizzi, CIDR, maschere e intervalli', () => {
    expect(q('10.0.0.1')).toMatchObject({ version: 4, start: 167772161n, end: 167772161n });
    expect(rangeText(4, q('10.0.0.0 255.255.255.0'))).toBe('10.0.0.0 - 10.0.0.255');
    expect(rangeText(4, q('10.0.0.1-10.0.0.9'))).toBe('10.0.0.1 - 10.0.0.9');
    expect(rangeText(6, q('2001:db8::/126'))).toBe('2001:db8:: - 2001:db8::3');
    expect(q('10.0.0.5/24').hostBits).toBe(true);
    expect(q('10.0.0.0/24').hostBits).toBe(false);
  });

  it('rifiuta voci non valide', () => {
    for (const s of ['', 'ciao', '10.0.0.256', '10.0.0.0/33', '2001:db8::/129', '10.0.0.9-10.0.0.1', '10.0.0.1-2001:db8::1', '10.0.0.0/24-10.0.1.0', 'fe80::1%eth0', '010.0.0.1'])
      expect(parseEntry(s), s).toBeNull();
  });

  it('divide righe, commenti e separatori, e segnala gli errori con la riga', () => {
    const p = parseList('# titolo\n10.0.0.0/24, 10.0.1.0/24; 10.0.2.1 10.0.2.2 # nota\n\n10.0.3.1 - 10.0.3.4\nboh\n10.1.0.0 255.255.0.0');
    expect(p.entries.map((e) => e.text)).toEqual(['10.0.0.0/24', '10.0.1.0/24', '10.0.2.1', '10.0.2.2', '10.0.3.1-10.0.3.4', '10.1.0.0 255.255.0.0']);
    expect(p.bad).toEqual([{ text: 'boh', line: 5 }]);
  });

  it('ha un tetto al numero di voci', () => {
    expect(parseList('1.1.1.1\n'.repeat(MAX_ENTRIES)).tooBig).toBe(false);
    expect(parseList('1.1.1.1\n'.repeat(MAX_ENTRIES + 1))).toEqual({ entries: [], bad: [], tooBig: true });
  });
});

describe('aggregazione', () => {
  it('unisce reti adiacenti e contenute', () => {
    expect(cidrs('192.168.0.0/24\n192.168.1.0/24')).toEqual(['192.168.0.0/23']);
    expect(cidrs('10.0.0.0/8\n10.1.0.0/16\n10.0.0.0/8')).toEqual(['10.0.0.0/8']);
    expect(cidrs('192.168.1.0/24\n192.168.2.0/24')).toEqual(['192.168.1.0/24', '192.168.2.0/24']);
    expect(cidrs('2001:db8::/33\n2001:db8:8000::/33')).toEqual(['2001:db8::/32']);
  });

  it('copre i casi estremi', () => {
    expect(cidrs('0.0.0.0/1\n128.0.0.0/1')).toEqual(['0.0.0.0/0']);
    expect(cidrs('::/1\n8000::/1')).toEqual(['::/0']);
    expect(cidrs('255.255.255.255')).toEqual(['255.255.255.255/32']);
    expect(cidrs('10.0.0.0/24', '10.0.0.0/8')).toEqual([]);
  });

  it('esclude reti (complemento esatto)', () => {
    // come `ipaddress.address_exclude` di Python: 192.0.2.0/28 meno 192.0.2.1/32
    expect(cidrs('192.0.2.0/28', '192.0.2.1/32')).toEqual(['192.0.2.0/32', '192.0.2.2/31', '192.0.2.4/30', '192.0.2.8/29']);
    expect(cidrs('0.0.0.0/0', '10.0.0.0/8')).toEqual(['0.0.0.0/5', '8.0.0.0/7', '11.0.0.0/8', '12.0.0.0/6', '16.0.0.0/4', '32.0.0.0/3', '64.0.0.0/2', '128.0.0.0/1']);
  });

  it('converte intervalli in CIDR', () => {
    expect(cidrs('192.168.0.1-192.168.0.6')).toEqual(['192.168.0.1/32', '192.168.0.2/31', '192.168.0.4/31', '192.168.0.6/32']);
    expect(rangeToCidrs(6, { start: 1n, end: (1n << 128n) - 2n }).length).toBe(254);
  });

  it('separa IPv4 e IPv6 e conta indirizzi tolti', () => {
    const r = aggregate(parseList('10.0.0.0/30\n2001:db8::/127').entries, parseList('10.0.0.1').entries);
    expect(r.families.map((f) => [f.version, f.addresses, f.removed])).toEqual([[4, 3n, 1n], [6, 2n, 0n]]);
  });

  it('non dà un risultato incompleto oltre il limite di prefissi', () => {
    const lines: string[] = [];
    // 1000 intervalli con moltissimi prefissi ciascuno
    for (let i = 0; i < 1000; i++) lines.push(`2001:db8:${i.toString(16)}::1-2001:db8:${i.toString(16)}::ffff:ffff:fffe`);
    const r = aggregate(parseList(lines.join('\n')).entries, []);
    expect(r).toEqual({ families: [], tooMany: true });
    expect(MAX_PREFIXES).toBe(50_000);
  });
});

/** Generatore deterministico, per le prove a proprietà. */
function random(seed: number) {
  let s = seed;
  return (n: number) => {
    s = (s * 48271) % 2147483647;
    return s % n;
  };
}

describe('proprietà: stesso insieme di indirizzi prima e dopo', () => {
  for (const version of [4, 6] as Version[]) {
    it(`IPv${version}: confronto con un insieme calcolato indirizzo per indirizzo`, () => {
      const rnd = random(version * 1000 + 7);
      const base = version === 4 ? q('10.0.0.0').start : q('2001:db8:ffff:ffff:ffff:ffff:ffff:ff00').start;
      const make = () =>
        Array.from({ length: 1 + rnd(8) }, (): Range => {
          const a = rnd(256);
          return { start: base + BigInt(a), end: base + BigInt(Math.min(255, a + rnd(rnd(3) === 0 ? 100 : 12))) };
        });
      const set = (ranges: Range[]) => {
        const s = new Set<number>();
        for (const r of ranges) for (let x = r.start; x <= r.end; x++) s.add(Number(x - base));
        return s;
      };
      for (let round = 0; round < 300; round++) {
        const inc = make();
        const exc = make();
        const excluded = set(exc);
        const expected = [...set(inc)].filter((x) => !excluded.has(x)).sort((a, b) => a - b);
        const result = subtractRanges(mergeRanges(inc), mergeRanges(exc));
        expect([...set(result)].sort((a, b) => a - b)).toEqual(expected);
        expect(countAddresses(result)).toBe(BigInt(expected.length));
        const blocks = result.flatMap((r) => rangeToCidrs(version, r));
        const bits = version === 4 ? 32 : 128;
        const covered = blocks.map((c) => ({ start: c.address, end: c.address + (1n << BigInt(bits - c.prefix)) - 1n }));
        expect([...set(covered)].sort((a, b) => a - b)).toEqual(expected);
        // blocchi allineati, disgiunti e minimi: nessuno è unibile nel blocco doppio che lo contiene
        for (const c of blocks) {
          const size = 1n << BigInt(bits - c.prefix);
          expect(c.address % size).toBe(0n);
          const parent = c.address - (c.address % (size * 2n));
          const full = result.some((r) => r.start <= parent && r.end >= parent + size * 2n - 1n);
          expect(full).toBe(false);
        }
        expect(countAddresses(covered)).toBe(BigInt(expected.length));
      }
    });
  }
});

describe('sovrapposizioni e appartenenza', () => {
  it('distingue doppioni, contenute e parziali', () => {
    const o = findOverlaps(parseList('10.0.0.0/24\n10.0.0.0/24\n10.0.0.128/25\n10.0.0.200-10.0.1.5\n192.168.0.0/24\n::/0').entries);
    expect(o.count).toBe(3);
    expect(o.list.map((x) => [x.kind, x.entry.line, x.other.line])).toEqual([['duplicate', 2, 1], ['contained', 3, 1], ['partial', 4, 1]]);
  });

  it('dice se un indirizzo o una rete sta nel risultato', () => {
    const inc = parseList('10.0.0.0/24\n10.0.2.0/24').entries;
    const { families } = aggregate(inc, parseList('10.0.0.7').entries);
    expect(membership(families, q('10.0.0.6'))).toBe('inside');
    expect(membership(families, q('10.0.0.7'))).toBe('outside');
    expect(membership(families, q('10.0.0.0/24'))).toBe('partly');
    expect(membership(families, q('10.0.0.200-10.0.2.3'))).toBe('partly');
    expect(membership(families, q('2001:db8::1'))).toBe('outside');
    expect(touching(inc, q('10.0.2.9')).map((e) => e.line)).toEqual([2]);
  });
});
