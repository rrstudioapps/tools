// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  analyzeMac, compressIpv6, formatEui64, formatMac, generateMacs, linkLocal, modifiedEui64, parseMac, parsePrefix,
} from './mac-address-tool';

const mac = (s: string): number[] => parseMac(s)!;

describe('parseMac', () => {
  it('legge i quattro formati', () => {
    const want = [0x00, 0x1a, 0x2b, 0x3c, 0x4d, 0x5e];
    for (const s of ['00:1a:2b:3c:4d:5e', '00-1A-2B-3C-4D-5E', '001a.2b3c.4d5e', ' 001A2B3C4D5E ', '0:1a:2b:3c:4d:5e']) {
      expect(parseMac(s)).toEqual(want);
    }
  });
  it('rifiuta lunghezze, caratteri e separatori sbagliati', () => {
    for (const s of ['', '00:1a:2b:3c:4d', '00:1a:2b:3c:4d:5e:6f', '00:1a-2b:3c:4d:5e', '00:1g:2b:3c:4d:5e', '001a2b3c4d5', '001a.2b3c', '000:1a:2b:3c:4d:5e']) {
      expect(parseMac(s)).toBeNull();
    }
  });
});

describe('formatMac', () => {
  it('scrive nei quattro formati, maiuscolo e minuscolo', () => {
    const b = mac('001a2b3c4d5e');
    expect(formatMac(b, 'colon', true)).toBe('00:1A:2B:3C:4D:5E');
    expect(formatMac(b, 'hyphen', false)).toBe('00-1a-2b-3c-4d-5e');
    expect(formatMac(b, 'dot', false)).toBe('001a.2b3c.4d5e');
    expect(formatMac(b, 'bare', true)).toBe('001A2B3C4D5E');
  });
});

describe('analyzeMac', () => {
  it('distingue unicast/multicast e universale/locale', () => {
    expect(analyzeMac(mac('00:1a:2b:3c:4d:5e'))).toMatchObject({ multicast: false, local: false, slap: null, special: null, firstBits: '00000000' });
    expect(analyzeMac(mac('03:00:00:00:00:01'))).toMatchObject({ multicast: true, local: true, slap: null, firstBits: '00000011' });
  });
  it('riconosce i quadranti SLAP (RFC 8948)', () => {
    expect(analyzeMac(mac('02:00:00:00:00:01')).slap).toBe('aai');
    expect(analyzeMac(mac('0a:00:00:00:00:01')).slap).toBe('eli');
    expect(analyzeMac(mac('0e:00:00:00:00:01')).slap).toBe('sai');
    expect(analyzeMac(mac('06:00:00:00:00:01')).slap).toBe('reserved');
  });
  it('riconosce gli indirizzi speciali dei registri IANA e IEEE', () => {
    const special = (s: string) => analyzeMac(mac(s)).special;
    expect(special('ff:ff:ff:ff:ff:ff')).toBe('broadcast');
    expect(special('00:00:00:00:00:00')).toBe('zero');
    expect(special('01:00:5e:7f:ff:fa')).toBe('ipv4multicast');
    expect(special('01:00:5e:80:00:00')).toBeNull();
    expect(special('33:33:00:00:00:01')).toBe('ipv6multicast');
    expect(special('01:80:c2:00:00:0e')).toBe('bridge');
    expect(special('00:00:5e:00:01:0a')).toBe('vrrp');
    expect(special('00:00:5e:00:53:af')).toBe('documentation');
  });
});

describe('EUI-64 e IPv6', () => {
  it('riproduce l’esempio dell’appendice A di RFC 4291', () => {
    const e = modifiedEui64(mac('34-56-78-9A-BC-DE'));
    expect(formatEui64(e, true)).toBe('36:56:78:FF:FE:9A:BC:DE');
    expect(linkLocal(mac('34-56-78-9A-BC-DE'))).toBe('fe80::3656:78ff:fe9a:bcde');
  });
  it('allunga il blocco di zeri e toglie gli zeri iniziali', () => {
    expect(linkLocal(mac('02:00:00:00:00:01'))).toBe('fe80::ff:fe00:1');
  });
  it('segue RFC 5952', () => {
    expect(compressIpv6([0x2001, 0xdb8, 0, 1, 1, 1, 1, 1])).toBe('2001:db8:0:1:1:1:1:1');
    expect(compressIpv6([0x2001, 0xdb8, 0, 0, 1, 0, 0, 1])).toBe('2001:db8::1:0:0:1');
    expect(compressIpv6([0x2001, 0, 0, 1, 0, 0, 0, 1])).toBe('2001:0:0:1::1');
    expect(compressIpv6([0, 0, 0, 0, 0, 0, 0, 0])).toBe('::');
    expect(compressIpv6([0xfe80, 0, 0, 0, 0, 0, 0, 0])).toBe('fe80::');
  });
});

describe('generatore', () => {
  it('controlla il prefisso', () => {
    expect(parsePrefix('', 'aai')).toEqual({ ok: true, bytes: [] });
    expect(parsePrefix('02:ab:', 'aai')).toEqual({ ok: true, bytes: [0x02, 0xab] });
    expect(parsePrefix('02ab.cd', 'aai')).toEqual({ ok: true, bytes: [0x02, 0xab, 0xcd] });
    expect(parsePrefix('0a', 'any')).toEqual({ ok: true, bytes: [0x0a] });
    expect(parsePrefix('0a', 'aai')).toEqual({ ok: false, error: 'quadrant' });
    expect(parsePrefix('00:1a', 'any')).toEqual({ ok: false, error: 'universal' });
    expect(parsePrefix('03', 'any')).toEqual({ ok: false, error: 'multicast' });
    expect(parsePrefix('2', 'any')).toEqual({ ok: false, error: 'format' });
    expect(parsePrefix('02:00:00:00:00:00', 'any')).toEqual({ ok: false, error: 'format' });
  });
  it('genera indirizzi locali unicast del quadrante scelto', () => {
    const ones = (n: number) => new Uint8Array(n).fill(0xff);
    expect(generateMacs(1, [], 'aai', ones)).toEqual([[0xf2, 255, 255, 255, 255, 255]]);
    expect(generateMacs(1, [], 'any', ones)).toEqual([[0xfe, 255, 255, 255, 255, 255]]);
    for (const b of generateMacs(50, [], 'aai')) expect(analyzeMac(b).slap).toBe('aai');
  });
  it('rispetta prefisso e limiti, senza doppioni', () => {
    const list = generateMacs(1000, [2, 0, 0, 0, 0], 'aai');
    expect(list).toHaveLength(100);
    expect(new Set(list.map((b) => b[5])).size).toBe(100);
    expect(list.every((b) => b.slice(0, 5).join() === '2,0,0,0,0')).toBe(true);
    expect(generateMacs(0, [], 'aai')).toEqual([]);
    expect(generateMacs(NaN, [], 'aai')).toEqual([]);
  });
});
