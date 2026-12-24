// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { DEFAULT_CONFIG, buildCommands, escapeSubject, isDnsName, isIpv4, isIpv6, parseSan, quotePosix, type OpensslConfig } from './openssl-command-builder';

const build = (patch: Partial<OpensslConfig> = {}) => buildCommands({ ...DEFAULT_CONFIG, ...patch });
const lines = (patch: Partial<OpensslConfig> = {}) => build(patch).commands.map((c) => c.line);
const codes = (patch: Partial<OpensslConfig>) => build(patch).issues.map((i) => i.code);

describe('openssl: valori', () => {
  it('protegge argomenti e soggetto', () => {
    expect(quotePosix("O'Brien key.pem")).toBe(`'O'\\''Brien key.pem'`);
    expect(escapeSubject('A/B+C\\D')).toBe('A\\/B\\+C\\\\D');
  });
  it('riconosce indirizzi (RFC 5952 e RFC 5737) e nomi', () => {
    expect(isIpv4('192.0.2.1')).toBe(true);
    for (const bad of ['256.0.0.1', '1.2.3', '01.2.3.4']) expect(isIpv4(bad)).toBe(false);
    for (const ok of ['2001:db8::1', '::1', '::ffff:192.0.2.1', '2001:db8:0:0:0:0:2:1']) expect(isIpv6(ok), ok).toBe(true);
    for (const bad of ['2001:db8', '1::2::3', 'g::1', '1:2:3:4:5:6:7:8:9']) expect(isIpv6(bad), bad).toBe(false);
    expect(isDnsName('*.example.com', true)).toBe(true);
    expect(isDnsName('*.example.com')).toBe(false);
    for (const bad of ['a b', '-a.com', 'città.it', 'a..b', '999.1']) expect(isDnsName(bad, true), bad).toBe(false);
  });
  it('legge i nomi alternativi', () => {
    expect(parseSan('example.com, *.example.com\n192.0.2.1\n::1\na@b.it\nDNS:x.it\nhttps://x.it/a').entries).toEqual([
      'DNS:example.com', 'DNS:*.example.com', 'IP:192.0.2.1', 'IP:::1', 'email:a@b.it', 'DNS:x.it', 'URI:https://x.it/a',
    ]);
    expect(parseSan('città.it\nIP:abc').bad).toEqual(['città.it', 'IP:abc']);
  });
});

describe('openssl: comandi', () => {
  it('crea chiavi', () => {
    expect(lines()).toEqual([
      'openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out key.pem',
      'chmod 600 key.pem',
      'openssl pkey -in key.pem -pubout',
    ]);
    expect(lines({ keyType: 'ec', curve: 'P-384', keyEncrypt: true })[0]).toBe(
      'openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-384 -aes-256-cbc -out key.pem',
    );
    expect(lines({ keyType: 'ed25519' })[0]).toBe('openssl genpkey -algorithm ED25519 -out key.pem');
  });
  it('crea CSR con SAN', () => {
    expect(lines({ task: 'csr', country: 'it', org: 'Rossi & C' })[0]).toBe(
      "openssl req -newkey rsa:3072 -nodes -keyout key.pem -subj '/C=IT/O=Rossi & C/CN=example.com' -addext subjectAltName=DNS:example.com,DNS:www.example.com -addext extendedKeyUsage=serverAuth -out request.csr",
    );
    expect(lines({ task: 'csr', newKey: false, serverAuth: false, san: '' })[0]).toBe(
      'openssl req -new -key key.pem -subj /CN=example.com -out request.csr',
    );
    expect(codes({ task: 'csr', san: '' })).toContain('noSan');
    expect(codes({ task: 'csr', cn: 'altro.it' })).toContain('cnNotInSan');
    expect(codes({ task: 'csr', country: 'ITA' })).toContain('country');
    expect(codes({ task: 'csr', cn: 'a'.repeat(65) })).toContain('tooLong');
    expect(lines({ task: 'csr', org: 'Città' })[0]).toContain('-utf8 -subj');
  });
  it('crea certificati autofirmati', () => {
    const [first] = lines({ task: 'selfsigned', keyType: 'ed25519', digest: 'sha512' });
    expect(first).toContain('openssl req -x509 -days 365 -newkey ed25519 -nodes');
    expect(first).not.toContain('sha512');
    expect(codes({ task: 'selfsigned', days: '0' })).toContain('days');
    expect(codes({ task: 'selfsigned', certFile: 'key.pem' })).toContain('same');
  });
  it('legge senza mostrare la chiave privata', () => {
    expect(lines({ task: 'read', readKind: 'key', readFile: 'key.pem' })).toEqual(['openssl pkey -in key.pem -noout -text_pub']);
    expect(lines({ task: 'read', readKind: 'csr', readFile: 'r.csr', format: 'der' })).toEqual(['openssl req -inform DER -in r.csr -noout -text -verify']);
    expect(lines({ task: 'read' })).toHaveLength(2);
  });
  it('controlla un server', () => {
    expect(lines({ task: 'sclient' })[0]).toBe('openssl s_client -connect example.com:443 -servername example.com -verify_hostname example.com </dev/null');
    expect(lines({ task: 'sclient', host: '[2001:db8::1]', port: '8443' })[0]).toBe("openssl s_client -connect '[2001:db8::1]:8443' </dev/null");
    expect(lines({ task: 'sclient', host: '192.0.2.1', servername: 'a.it', starttls: 'smtp' })[0]).toContain('-servername a.it -verify_hostname a.it -starttls smtp');
    expect(codes({ task: 'sclient', host: 'https://a.it' })).toContain('host');
    expect(codes({ task: 'sclient', port: '70000' })).toContain('port');
  });
  it('converte i formati', () => {
    expect(lines({ task: 'convert' })).toEqual(['openssl x509 -in cert.pem -outform DER -out cert.der']);
    expect(lines({ task: 'convert', conversion: 'der2pem' })).toEqual(['openssl x509 -inform DER -in cert.der -out cert.pem']);
    expect(lines({ task: 'convert', conversion: 'pem2pfx', chainFile: 'ca.pem' })).toEqual([
      'openssl pkcs12 -export -inkey key.pem -in cert.pem -certfile ca.pem -out bundle.pfx',
    ]);
    expect(lines({ task: 'convert', conversion: 'pfx2pem', pfxPart: 'key', noKeyPassword: true })[0]).toBe(
      'openssl pkcs12 -in bundle.pfx -nocerts -nodes -out bundle.pem',
    );
  });
  it('confronta chiave e certificato, impronta', () => {
    expect(lines({ task: 'match' })).toEqual([
      'openssl x509 -in cert.pem -noout -pubkey | openssl sha256',
      'openssl pkey -in key.pem -pubout | openssl sha256',
    ]);
    expect(lines({ task: 'fingerprint' })).toEqual(['openssl x509 -in cert.pem -noout -fingerprint -sha256']);
  });
  it('cifra con PBKDF2 e senza password sulla riga', () => {
    const [enc] = lines({ task: 'encrypt' });
    expect(enc).toBe('openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -salt -in document.pdf -out document.pdf.enc');
    expect(lines({ task: 'encrypt', direction: 'decrypt' })[0]).toBe(
      'openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 -in document.pdf.enc -out document.pdf',
    );
    expect(codes({ task: 'encrypt', iter: '10' })).toContain('iter');
    for (const task of ['key', 'csr', 'selfsigned', 'convert', 'encrypt'] as const) expect(lines({ task }).join(' ')).not.toMatch(/-pass(in|out)?\b|-k /);
  });
  it('niente comandi con errori', () => {
    expect(build({ keyFile: ' ' }).commands).toEqual([]);
    expect(lines({ keyFile: '-k.pem' })[0]).toContain('-out ./-k.pem');
  });
});
