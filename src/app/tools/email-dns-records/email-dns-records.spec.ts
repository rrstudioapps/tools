// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  buildDkim, buildDmarc, buildSpf, checkDkim, checkDmarc, checkSpf, cleanDomain, extractRecords, parsePublicKey, splitStrings,
  validDomainSpec, zoneLine, type Issue, type SpfInput,
} from './email-dns-records';

const codes = (issues: Issue[], level?: string) => issues.filter((i) => !level || i.level === level).map((i) => i.code);
const spf = (record: string) => checkSpf([record]);

// RFC 6376, appendice C
const RSA_1024 =
  'MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDwIRP/UC3SBsEmGqZ9ZJW3/DkMoGeLnQg1fWn7/zYtIxN2SnFCjxOCKG9v3b4jYfcTNh5ijSsq631uBItLa7od+v/RtdC2UzJ1lWT947qR+Rcac2gbto/NMqJ0fzfVjH4OuKhitdY9tf6mcwGjaNBcWToIMmPSPDdQPNUYckcQ2QIDAQAB';
// RFC 8463, appendice A
const ED25519 = '11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=';

describe('testo e record incollati', () => {
  it('spezza a 255 ottetti', () => {
    expect(splitStrings('a'.repeat(600)).map((s) => s.length)).toEqual([255, 255, 90]);
    expect(splitStrings('a'.repeat(254) + 'è')).toEqual(['a'.repeat(254), 'è']);
  });

  it('scrive la riga di zona', () => {
    expect(zoneLine('example.com', 'v=spf1 -all')).toBe('example.com. IN TXT "v=spf1 -all"');
    expect(zoneLine('example.com', 'a'.repeat(256))).toContain('(\n');
  });

  it('unisce le stringhe fra virgolette e separa i record', () => {
    expect(extractRecords('example.com. 3600 IN TXT ( "v=spf1 ip4:192.0.2.1 " ; nota\n "-all" )\nexample.com. TXT "google=abc"')).toEqual([
      'v=spf1 ip4:192.0.2.1 -all',
      'google=abc',
    ]);
    expect(extractRecords('v=spf1 -all\n\nv=spf1 ~all')).toHaveLength(2);
    expect(extractRecords('v=DKIM1; p=abc\ndef')).toEqual(['v=DKIM1; p=abc def']);
    expect(extractRecords('example.com IN TXT v=spf1 -all')).toEqual(['v=spf1 -all']);
  });

  it('controlla i domini', () => {
    expect(cleanDomain(' Example.COM. ')).toBe('example.com');
    expect(cleanDomain('localhost')).toBeNull();
    expect(cleanDomain('192.0.2.1')).toBeNull();
    expect(cleanDomain('a_b.example.com')).toBeNull();
  });
});

describe('SPF (RFC 7208)', () => {
  it('accetta gli esempi dell’appendice A e di §3', () => {
    const examples = [
      'v=spf1 a -all', 'v=spf1 a:example.org -all', 'v=spf1 mx -all', 'v=spf1 mx:example.org -all', 'v=spf1 mx mx:example.org -all',
      'v=spf1 mx/30 mx:example.org/30 -all', 'v=spf1 ip4:192.0.2.128/28 -all', 'v=spf1 +mx a:colo.example.com/28 -all',
      'v=spf1 ip6:2001:db8::/32 a//64 -all', 'v=spf1 -include:ip4._spf.%{d} -include:ptr._spf.%{d} +all',
    ];
    for (const e of examples) {
      expect(codes(spf(e).issues, 'error'), e).toEqual(e.endsWith('+all') ? ['spf.plusAll'] : []);
    }
  });

  it('conta le ricerche DNS e applica il limite di 10', () => {
    expect(spf('v=spf1 a mx ip4:192.0.2.1 include:example.org exists:%{i}.example.org -all').lookups).toBe(4);
    const many = 'v=spf1 ' + Array.from({ length: 11 }, (_, i) => `include:s${i}.example.com`).join(' ') + ' -all';
    expect(codes(spf(many).issues, 'error')).toContain('spf.lookups');
    expect(spf('v=spf1 redirect=_spf.example.com').lookups).toBe(1);
    expect(spf('v=spf1 -all a redirect=example.com').lookups).toBe(0);
  });

  it('segnala record multipli, mancanti e il qualificatore finale', () => {
    expect(codes(checkSpf(['v=spf1 -all', 'v=spf1 ~all']).issues)).toContain('spf.multiple');
    expect(codes(checkSpf(['v=spf10 -all']).issues)).toEqual(['spf.noRecord']);
    expect(codes(spf('v=spf1 all').issues)).toContain('spf.plusAll');
    expect(codes(spf('v=spf1 ?all').issues)).toContain('spf.neutralAll');
    expect(codes(spf('v=spf1 mx').issues)).toContain('spf.noAll');
    expect(codes(spf('v=spf1 -all mx').issues)).toContain('spf.afterAll');
    expect(codes(spf('v=spf1 ptr -all').issues)).toContain('spf.ptr');
  });

  it('rifiuta i termini scritti male', () => {
    for (const bad of ['ip4:192.0.2.300', 'ip4:192.0.2.0/33', 'ip6:192.0.2.1', 'include', 'include:example', 'a/024', 'all:x', 'exists:%{z}.example.com']) {
      expect(codes(spf(`v=spf1 ${bad} -all`).issues, 'error'), bad).toEqual(['spf.syntax']);
    }
    expect(codes(spf('v=spf1 ipv4:192.0.2.1 -all').issues)).toContain('spf.unknown');
    expect(codes(spf('v=spf1 redirect=a.example.com redirect=b.example.com').issues)).toContain('spf.duplicate');
    expect(validDomainSpec('%{ir}.%{v}._spf.%{d2}')).toBe(true);
    expect(validDomainSpec('example.123')).toBe(false);
  });

  it('genera il record e segnala le voci sbagliate', () => {
    const input: SpfInput = { mx: true, a: false, ip4: '192.0.2.1, 198.51.100.0/24', ip6: 'ip6:2001:db8::/48', include: 'Example.org', all: '~all' };
    expect(buildSpf(input)).toEqual({ record: 'v=spf1 mx ip4:192.0.2.1 ip4:198.51.100.0/24 ip6:2001:db8::/48 include:example.org ~all', errors: [] });
    expect(codes(buildSpf({ ...input, ip4: 'nope', ip6: '', include: 'x' }).errors)).toEqual(['spf.ip4', 'spf.include']);
  });
});

describe('DKIM (RFC 6376, 8301, 8463)', () => {
  const rsa = parsePublicKey(RSA_1024);
  const input = { selector: 'brisbane', domain: 'example.com', key: RSA_1024, testing: false, strict: false };

  it('legge le chiavi degli esempi', () => {
    expect(rsa).toMatchObject({ type: 'rsa', bits: 1024, pkcs1: false });
    expect(parsePublicKey(ED25519)).toMatchObject({ type: 'ed25519', p: ED25519 });
    expect(parsePublicKey(`-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA${ED25519}\n-----END PUBLIC KEY-----`)).toMatchObject({ type: 'ed25519', p: ED25519 });
  });

  it('rifiuta chiavi private, certificati e testo qualsiasi', () => {
    expect(parsePublicKey('-----BEGIN PRIVATE KEY-----\nAAAA')).toEqual({ error: 'private' });
    // inizio DER di una chiave privata: SEQUENCE { INTEGER 0, INTEGER 5 }
    expect(parsePublicKey('MAYCAQACAQU=')).toEqual({ error: 'private' });
    expect(parsePublicKey('-----BEGIN CERTIFICATE-----')).toEqual({ error: 'certificate' });
    expect(parsePublicKey('ssh-ed25519 AAAA')).toEqual({ error: 'ssh' });
    expect(parsePublicKey('ciao!')).toEqual({ error: 'base64' });
    expect(parsePublicKey('AAAA')).toEqual({ error: 'der' });
    expect(parsePublicKey(RSA_1024.slice(0, 100))).toEqual({ error: 'der' });
  });

  it('genera il record sul nome del selettore', () => {
    const built = buildDkim({ ...input, testing: true, strict: true });
    expect(built.name).toBe('brisbane._domainkey.example.com');
    expect(built.value).toBe(`v=DKIM1; k=rsa; t=y:s; p=${RSA_1024}`);
    expect(codes(built.issues)).toEqual(['dkim.short']);
    expect(codes(buildDkim({ ...input, selector: 'a b', domain: '' }).issues)).toEqual(['domain', 'dkim.selector']);
    expect(buildDkim({ ...input, key: '-----BEGIN PRIVATE KEY-----' }).value).toBe('');
  });

  it('controlla i tag di un record', () => {
    expect(codes(checkDkim([`v=DKIM1; p=${RSA_1024}`]).issues, 'error')).toEqual([]);
    expect(codes(checkDkim([`v=DKIM1; k=ed25519; p=${ED25519}`]).issues)).toEqual([]);
    expect(codes(checkDkim([`v=DKIM1; k=ed25519; p=MCowBQYDK2VwAyEA${ED25519}`]).issues)).toEqual(['dkim.ed25519Raw']);
    expect(codes(checkDkim(['v=DKIM1; p=']).issues)).toEqual(['dkim.revoked']);
    expect(codes(checkDkim([`p=${ED25519}; v=DKIM1; k=ed25519`]).issues)).toEqual(['dkim.version']);
    expect(codes(checkDkim([`v=DKIM1; p=${ED25519}`]).issues)).toEqual(['dkim.mismatch']);
    expect(codes(checkDkim(['v=DKIM1; t=y; h=sha1']).issues)).toEqual(['dkim.noKey', 'dkim.testing', 'dkim.hash']);
    expect(codes(checkDkim(['v=DKIM1; p=; p=; x']).issues)).toEqual(['tags.syntax', 'tags.duplicate', 'dkim.revoked']);
  });
});

describe('DMARC (RFC 7489)', () => {
  it('accetta gli esempi dell’appendice B', () => {
    for (const record of [
      'v=DMARC1; p=none; rua=mailto:dmarc-feedback@example.com',
      'v=DMARC1; p=none; rua=mailto:dmarc-feedback@example.com; ruf=mailto:auth-reports@example.com',
      'v=DMARC1; p=quarantine; rua=mailto:dmarc-feedback@example.com,mailto:tld-test@thirdparty.example.net!10m; pct=25',
    ]) {
      expect(codes(checkDmarc([record], 'example.com').issues, 'error'), record).toEqual([]);
    }
  });

  it('indica il record di autorizzazione per i destinatari esterni (§7.1)', () => {
    expect(checkDmarc(['v=DMARC1; p=none; rua=mailto:r@example.net'], 'example.com').external).toEqual([
      { name: 'example.com._report._dmarc.example.net', value: 'v=DMARC1' },
    ]);
    expect(checkDmarc(['v=DMARC1; p=none; rua=mailto:r@mail.example.com'], 'example.com').external).toEqual([]);
  });

  it('segue le regole di scoperta della policy (§6.6.3)', () => {
    expect(codes(checkDmarc(['v=DMARC1; p=none', 'v=DMARC1; p=reject']).issues)).toContain('dmarc.multiple');
    expect(codes(checkDmarc(['v=dmarc1; p=none']).issues)).toEqual(['dmarc.noRecord']);
    expect(codes(checkDmarc(['v=DMARC1; p=block']).issues, 'error')).toEqual(['dmarc.policy']);
    expect(codes(checkDmarc(['v=DMARC1; sp=x; p=none; rua=mailto:a@example.com']).issues)).toContain('dmarc.policyFallback');
    expect(codes(checkDmarc(['v=DMARC1; adkim=x; p=reject; pct=150; rua=https://example.com/r']).issues, 'warn')).toEqual([
      'dmarc.uri', 'dmarc.order', 'dmarc.value', 'dmarc.value',
    ]);
  });

  it('genera il record', () => {
    const built = buildDmarc({ domain: 'example.com', p: 'reject', sp: 'quarantine', rua: 'a@example.com b@example.org', ruf: '', adkim: 's', aspf: 'r' });
    expect(built.name).toBe('_dmarc.example.com');
    expect(built.value).toBe('v=DMARC1; p=reject; sp=quarantine; adkim=s; rua=mailto:a@example.com,mailto:b@example.org');
    expect(built.external).toHaveLength(1);
    const bad = buildDmarc({ domain: 'example.com', p: 'none', sp: '', rua: 'a@', ruf: '', adkim: 'r', aspf: 'r' });
    expect([bad.value, codes(bad.issues)]).toEqual(['', ['dmarc.email']]);
  });
});
