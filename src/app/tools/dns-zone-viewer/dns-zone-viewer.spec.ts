// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_BYTES, MAX_RECORDS, SAMPLE_ZONE, groupByType, parseTtl, parseZone, resolveName, unescapeBytes, zoneToCsv, zoneToJson,
} from './dns-zone-viewer';

const codes = (text: string, origin = '') => parseZone(text, origin).issues.map((i) => i.code);
const HEAD = `$ORIGIN example.com.
$TTL 3600
@ IN SOA ns1 admin 1 7200 900 1209600 300
@ IN NS ns1
ns1 IN A 192.0.2.1
`;

// esempio di RFC 1035 §5.3, con domini e indirizzi riservati
const RFC_EXAMPLE = `@   IN  SOA     VENERA      Action\\.domains (
                                 20     ; SERIAL
                                 7200   ; REFRESH
                                 600    ; RETRY
                                 3600000; EXPIRE
                                 60)    ; MINIMUM

        NS      A.EXAMPLE.ORG.
        NS      VENERA
        NS      VAXA
        MX      10      VENERA
        MX      20      VAXA

A       A       192.0.2.103

VENERA  A       198.51.100.52
        A       203.0.113.32

VAXA    A       198.51.100.27
        A       203.0.113.33

$INCLUDE <SUBSYS>ISI-MAILBOXES.DTL
`;

describe('parseZone', () => {
  it('legge l’esempio di RFC 1035 §5.3', () => {
    const zone = parseZone(RFC_EXAMPLE, 'example.com');
    expect(zone.records).toHaveLength(11);
    expect(zone.records[0]).toMatchObject({
      name: 'example.com.', type: 'SOA', class: 'IN',
      data: 'VENERA.example.com. Action\\.domains.example.com. 20 7200 600 3600000 60',
    });
    expect(zone.records[1]).toMatchObject({ name: 'example.com.', type: 'NS', data: 'A.EXAMPLE.ORG.' });
    expect(zone.records[8]).toMatchObject({ name: 'VENERA.example.com.', data: '203.0.113.32' });
    expect(zone.issues.map((i) => i.code)).toEqual(['noTtl', 'notFollowed']);
  });

  it('non trova problemi oltre al punto dimenticato nell’esempio della pagina', () => {
    const zone = parseZone(SAMPLE_ZONE);
    expect(zone.records).toHaveLength(10);
    expect(zone.issues).toEqual([
      { level: 'warn', code: 'dot', line: 17, params: { name: 'www.example.com', result: 'www.example.com.example.com.' } },
    ]);
    expect(zone.records.find((r) => r.name === 'www.example.com.')?.ttl).toBe(300);
    expect(zone.records.find((r) => r.type === 'AAAA')).toMatchObject({ name: 'mail.example.com.', ttl: 3600 });
  });

  it('unisce le stringhe TXT e interpreta gli escape', () => {
    const [record] = parseZone('example.com. 60 TXT ( "a; (b)" ; commento\n  "\\"c\\059" )').records;
    expect(record.text).toBe('a; (b)"c;');
    expect(record.data).toBe('"a; (b)" "\\"c\\059"');
    expect(codes(`example.com. 60 TXT "${'x'.repeat(256)}"`)).toContain('txtLong');
    expect(unescapeBytes('è\\.')).toEqual([0xc3, 0xa8, 46]);
  });

  it('segnala CNAME insieme ad altri record, in cima o multipli', () => {
    expect(codes(HEAD + 'www CNAME ns1\nwww A 192.0.2.2')).toEqual(['cnameOther']);
    expect(codes(HEAD + '@ CNAME www.example.org.')).toEqual(['cnameApex']);
    expect(codes(HEAD + 'x CNAME a.example.org.\nx CNAME b.example.org.')).toEqual(['cnameMultiple']);
  });

  it('segnala NS e MX verso un CNAME o un indirizzo', () => {
    expect(codes(HEAD + 'mail CNAME ns1\n@ MX 10 mail')).toEqual(['targetCname']);
    expect(codes(HEAD + '@ MX 10 192.0.2.25.')).toEqual(['targetIp']);
    expect(codes(HEAD + '@ MX 0 .')).toEqual([]);
  });

  it('controlla il SOA', () => {
    expect(codes('$TTL 60\nexample.com. NS ns.example.org.')).toEqual(['noSoa']);
    expect(codes(HEAD + '@ SOA ns1 admin 2 7200 900 1209600 300')).toEqual(['soaMultiple']);
    expect(codes('$TTL 60\nexample.com. SOA ns.example.org. a.example.org. x 1 1 1 1\nexample.com. NS ns.example.org.')).toEqual(['soaNumber']);
    expect(codes('$TTL 60\nexample.com. SOA ns.example.org. a.example.org. 1 60 60 30 1\nexample.com. NS ns.example.org.')).toEqual(['soaRetry', 'soaExpire']);
  });

  it('controlla indirizzi, numeri, doppioni, TTL e nomi fuori zona', () => {
    expect(codes(HEAD + 'a A 192.0.2.999\nb AAAA 192.0.2.1\n@ MX x ns1')).toEqual(['ipv4', 'ipv6', 'number']);
    expect(codes(HEAD + 'NS1 A 192.0.2.1')).toEqual(['duplicate']);
    expect(codes(HEAD + 'ns1 60 A 192.0.2.2')).toEqual(['ttlMixed']);
    expect(codes(HEAD + 'www.example.org. A 192.0.2.2')).toEqual(['outside']);
  });

  it('segnala sintassi e direttive sbagliate', () => {
    expect(codes('$TTL x')).toEqual(['directive']);
    expect(codes('  IN A 192.0.2.1')).toEqual(['noOwner']);
    expect(codes(HEAD + 'x IN')).toEqual(['noType']);
    expect(codes(HEAD + 'x MX 10')).toEqual(['fields']);
    expect(codes(HEAD + 'x TXT "aperta')).toEqual(['quote']);
    expect(codes(HEAD + 'x A ( 192.0.2.3')).toEqual(['parenOpen']);
    expect(codes(HEAD + 'x FOO bar')).toEqual(['unknownType']);
    expect(codes('')).toEqual(['empty']);
  });

  it('senza origine lascia i nomi relativi e lo dice una volta sola', () => {
    const zone = parseZone('www 60 A 192.0.2.1\nftp 60 A 192.0.2.2');
    expect(zone.records[0].name).toBe('www');
    expect(zone.issues.filter((i) => i.code === 'noOrigin')).toHaveLength(1);
  });

  it('applica i limiti', () => {
    expect(codes('a'.repeat(MAX_BYTES + 1))).toEqual(['tooBig']);
    const many = Array.from({ length: MAX_RECORDS + 1 }, (_, i) => `h${i} A 192.0.2.1`).join('\n');
    expect(parseZone('$ORIGIN example.com.\n$TTL 1\n' + many).records).toHaveLength(MAX_RECORDS);
  });
});

describe('funzioni di appoggio', () => {
  it('legge le durate di BIND', () => {
    expect(parseTtl('1h30m')).toBe(5400);
    expect(parseTtl('2W')).toBe(1209600);
    expect(parseTtl('90')).toBe(90);
    expect(parseTtl('1h30')).toBeNull();
    expect(parseTtl('IN')).toBeNull();
  });

  it('completa i nomi', () => {
    expect(resolveName('@', 'example.com.')).toBe('example.com.');
    expect(resolveName('www', 'example.com.')).toBe('www.example.com.');
    expect(resolveName('www.example.org.', 'example.com.')).toBe('www.example.org.');
    expect(resolveName('a\\.', 'example.com.')).toBe('a\\..example.com.');
    expect(resolveName('com', '.')).toBe('com.');
  });

  it('raggruppa ed esporta', () => {
    const { records } = parseZone(HEAD + 't TXT "=1+1, x"');
    expect(groupByType(records).map((g) => g.type)).toEqual(['SOA', 'NS', 'A', 'TXT']);
    const csv = zoneToCsv(records).split('\r\n');
    expect(csv[0]).toBe('name,ttl,class,type,data');
    expect(csv[4]).toBe('t.example.com.,3600,IN,TXT,"""=1+1, x"""');
    expect(JSON.parse(zoneToJson(records))[3]).toEqual({ name: 't.example.com.', ttl: 3600, class: 'IN', type: 'TXT', data: '"=1+1, x"', text: '=1+1, x' });
  });
});
