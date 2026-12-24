// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  PRESETS, addSource, analyzePolicy, buildPolicy, cspHash, extractInline, extractPolicy, formatPolicy, parsePolicy, toBuilder, validValue,
} from './csp-generator';

const codes = (policy: string, ctx = {}): string[] => analyzePolicy(parsePolicy(policy), ctx).map((f) => f.code);
const SAFE = "default-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

describe('costruzione', () => {
  it('unisce le direttive nell\'ordine fisso e normalizza gli spazi', () => {
    expect(buildPolicy({ 'img-src': "  'self'   data: ", 'default-src': "'self'", 'font-src': '  ' }, true)).toEqual({
      policy: "default-src 'self'; img-src 'self' data:; upgrade-insecure-requests",
      invalid: [],
    });
  });
  it('esclude i valori con caratteri che romperebbero la riga', () => {
    for (const bad of ['a; script-src *', 'a, b', 'a"b', 'a\\b', 'è.example']) expect(validValue(bad)).toBe(false);
    expect(buildPolicy({ 'img-src': 'a;b' }, false)).toEqual({ policy: '', invalid: ['img-src'] });
  });
  it('i modelli pronti non hanno avvisi', () => {
    for (const p of Object.values(PRESETS)) {
      expect(analyzePolicy(parsePolicy(buildPolicy(p.values, p.upgrade).policy))).toEqual([]);
    }
  });
});

describe('formati', () => {
  const policy = "default-src 'self'; img-src /a$b%20&c; frame-ancestors 'none'";
  it('intestazione, anche Report-Only', () => {
    expect(formatPolicy(policy, 'header', false).text).toBe('Content-Security-Policy: ' + policy);
    expect(formatPolicy(policy, 'header', true).text).toMatch(/^Content-Security-Policy-Report-Only: /);
  });
  it('nginx e Apache con i caratteri speciali protetti', () => {
    expect(formatPolicy(policy, 'nginx', false).text).toBe(
      'add_header Content-Security-Policy "default-src \'self\'; img-src /a%24b%20&c; frame-ancestors \'none\'" always;',
    );
    expect(formatPolicy(policy, 'apache', false).text).toContain('img-src /a$b%%20&c');
  });
  it('meta: toglie le direttive ignorate e rifiuta Report-Only', () => {
    const r = formatPolicy(policy, 'meta', false);
    expect(r.removed).toEqual(['frame-ancestors']);
    expect(r.text).toBe('<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; img-src /a$b%20&amp;c">');
    expect(formatPolicy(policy, 'meta', true)).toMatchObject({ text: '', unsupported: true });
  });
  it('quello che esce si rilegge', () => {
    for (const f of ['header', 'meta', 'nginx', 'apache'] as const) {
      const got = extractPolicy(formatPolicy("default-src 'self'; img-src a%20b", f, false).text);
      expect(got.policy).toBe("default-src 'self'; img-src a%20b");
      expect(got.source).toBe(f);
    }
  });
});

describe('lettura', () => {
  it('riconosce la policy da sola, Report-Only e policy multiple', () => {
    expect(extractPolicy("default-src 'self'")).toMatchObject({ source: 'raw', multiple: false });
    expect(extractPolicy("content-security-policy-report-only: default-src 'self', img-src *")).toMatchObject({
      policy: "default-src 'self'",
      reportOnly: true,
      multiple: true,
    });
  });
  it('nomi senza maiuscole e doppioni: vale il primo', () => {
    const p = parsePolicy("Script-Src 'self';;script-src *");
    expect(p.directives.get('script-src')).toEqual(["'self'"]);
    expect(p.duplicates).toEqual(['script-src']);
  });
  it('porta la policy nel costruttore', () => {
    expect(toBuilder("default-src 'self'; sandbox; upgrade-insecure-requests; sandbox allow-forms")).toEqual({
      values: { 'default-src': "'self'" },
      upgrade: true,
    });
  });
});

describe('avvisi', () => {
  it('policy buona: nessun avviso', () => {
    expect(codes(SAFE)).toEqual([]);
  });
  it('policy vuota e mancanze', () => {
    expect(codes('')).toEqual(['empty']);
    expect(codes("img-src 'self'")).toEqual(expect.arrayContaining(['noDefault', 'noScript', 'noObject', 'noBase', 'noForm', 'noFrame']));
  });
  it('unsafe-inline è grave, ma ignorato se c\'è un nonce', () => {
    expect(codes(SAFE + "; script-src 'unsafe-inline'")).toContain('unsafeInline');
    const c = codes(SAFE + "; script-src 'unsafe-inline' 'nonce-MDEyMzQ1Njc4OWFiY2RlZg=='");
    expect(c).toEqual(['inlineIgnored']);
  });
  it('jolly, data:, eval, http', () => {
    expect(codes(SAFE + "; script-src * data: 'unsafe-eval' http://a.example")).toEqual(
      expect.arrayContaining(['scriptWild', 'scriptData', 'unsafeEval', 'insecure']),
    );
    expect(codes(SAFE + '; img-src * ; connect-src https:')).toEqual(['wildcard', 'broad']);
  });
  it('strict-dynamic fa ignorare gli host', () => {
    expect(codes(SAFE + "; script-src 'strict-dynamic' 'sha256-abc=' https:")).toEqual(['strictDynamic']);
    expect(codes(SAFE + "; script-src 'strict-dynamic'")).toEqual(['strictAlone']);
  });
  it('parole chiave senza apici, nonce corto, none con altro, direttive sconosciute', () => {
    expect(codes(SAFE + '; img-src self')).toEqual(['unquoted']);
    expect(codes(SAFE + "; script-src 'nonce-abc'")).toEqual(['weakNonce']);
    expect(codes(SAFE + "; img-src 'none' a.example")).toEqual(['noneMixed']);
    expect(codes(SAFE + '; scrip-src x; plugin-types a/b')).toEqual(['unknown', 'deprecated']);
  });
  it('contesto meta e Report-Only', () => {
    expect(codes(SAFE, { meta: true })).toEqual(['metaIgnored']);
    expect(codes(SAFE, { reportOnly: true })).toEqual(['reportOnly']);
  });
});

describe('hash', () => {
  // SHA-2 di «abc» (FIPS 180-4) in base64
  it('vettori noti', async () => {
    expect(await cspHash('abc', 'sha256')).toBe("'sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0='");
    expect(await cspHash('abc', 'sha384')).toBe("'sha384-ywB1P0WjXou1oD1pmsZQBycsMqsO3tFjGotgWkP/W+2AhgcroefMI1i67KE0yCWn'");
    expect(await cspHash('abc', 'sha512')).toBe(
      "'sha512-3a81oZNherrMQXNJriBBMRLm+k6JqX6iCp7u5ktV05ohkpkqJ0/BqDa6PCOj/uu9RU1EI2Q86A4qmslPpUyknw=='",
    );
  });
  it('estrae solo il codice inline eseguibile, con fine riga LF', () => {
    const html =
      '<!-- <script>no()</script> --><script src="a.js"></script><script type="application/ld+json">{}</script>' +
      '<script data-x=">">\r\n a()\r\n</script><style>p{}</style>';
    expect(extractInline(html)).toEqual([
      { kind: 'script', content: '\n a()\n' },
      { kind: 'style', content: 'p{}' },
    ]);
  });
  it('testo senza tag = script intero, spazi compresi', () => {
    expect(extractInline(' a < b \n')).toEqual([{ kind: 'script', content: ' a < b \n' }]);
    expect(extractInline('')).toEqual([]);
  });
  it('aggiunge l\'hash al campo', () => {
    expect(addSource({}, 'script-src', "'sha256-x'")).toEqual({ 'script-src': "'self' 'sha256-x'" });
    expect(addSource({ 'script-src': "'none'" }, 'script-src', "'sha256-x'")['script-src']).toBe("'sha256-x'");
    expect(addSource({ 'script-src': "a.example 'sha256-x'" }, 'script-src', "'sha256-x'")['script-src']).toBe("a.example 'sha256-x'");
  });
});
