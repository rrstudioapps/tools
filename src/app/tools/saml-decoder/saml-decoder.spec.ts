// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { deflateRawSync } from 'node:zlib';
import { MAX_INPUT_CHARS, decodeSaml, parseInstant, shortAlgorithm, timeStatus, type DecodeResult } from './saml-decoder';

const NOW = Date.parse('2026-12-07T10:00:00Z');
const NS = 'xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"';

const REQUEST = `<samlp:AuthnRequest ${NS} ID="_req1" Version="2.0" IssueInstant="2026-12-07T09:59:00Z" Destination="https://idp.example.com/sso" AssertionConsumerServiceURL="https://sp.example.com/acs"><saml:Issuer>https://sp.example.com</saml:Issuer><samlp:NameIDPolicy Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress"/></samlp:AuthnRequest>`;

const signature = (ref: string, alg = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256') =>
  `<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#"><ds:SignedInfo><ds:SignatureMethod Algorithm="${alg}"/><ds:Reference URI="${ref}"><ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/></ds:Reference></ds:SignedInfo><ds:SignatureValue>AAAA</ds:SignatureValue><ds:KeyInfo><ds:X509Data><ds:X509Certificate>MIIB</ds:X509Certificate></ds:X509Data></ds:KeyInfo></ds:Signature>`;

const assertion = (id: string, sig = '') =>
  `<saml:Assertion ID="${id}" Version="2.0" IssueInstant="2026-12-07T09:59:00Z"><saml:Issuer>https://idp.example.com</saml:Issuer>${sig}<saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">mario@example.com</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData NotOnOrAfter="2026-12-07T09:30:00Z" Recipient="https://sp.example.com/acs"/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="2026-12-07T09:55:00Z" NotOnOrAfter="2026-12-07T10:05:00Z"><saml:AudienceRestriction><saml:Audience>https://sp.example.com</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AuthnStatement AuthnInstant="2026-12-07T09:59:00Z" SessionIndex="_s1"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement><saml:AttributeStatement><saml:Attribute Name="urn:oid:2.5.4.42" FriendlyName="givenName"><saml:AttributeValue>Mario</saml:AttributeValue></saml:Attribute><saml:Attribute Name="groups"><saml:AttributeValue>admin</saml:AttributeValue><saml:AttributeValue>dev</saml:AttributeValue></saml:Attribute></saml:AttributeStatement></saml:Assertion>`;

const response = (inner: string) =>
  `<samlp:Response ${NS} ID="_resp" Version="2.0" IssueInstant="2026-12-07T09:59:00Z" InResponseTo="_req1"><saml:Issuer>https://idp.example.com</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${inner}</samlp:Response>`;

const b64 = (s: string) => Buffer.from(s).toString('base64');
const deflated = (s: string) => deflateRawSync(Buffer.from(s)).toString('base64');

function ok(r: DecodeResult) {
  if (!r.ok) throw new Error(r.error);
  return r;
}
const error = (input: string) => {
  const r = decodeSaml(input, NOW);
  return r.ok ? '' : r.error;
};
const field = (fields: { id: string; value: string }[], id: string) => fields.find((f) => f.id === id)?.value;

describe('saml-decoder: binding', () => {
  it('URL Redirect con deflate, RelayState e firma dell’URL', () => {
    const url = `https://idp.example.com/sso?SAMLRequest=${encodeURIComponent(deflated(REQUEST))}&RelayState=%2Fhome%20page&SigAlg=${encodeURIComponent('http://www.w3.org/2001/04/xmldsig-more#rsa-sha256')}&Signature=abc%3D#x`;
    const r = ok(decodeSaml(url, NOW));
    expect(r.envelope).toMatchObject({ binding: 'redirect', param: 'SAMLRequest', relayState: '/home page', urlSignature: true });
    expect(shortAlgorithm(r.envelope.sigAlg)).toBe('rsa-sha256');
    expect(r.message.type).toBe('AuthnRequest');
    expect(field(r.message.fields, 'issuer')).toBe('https://sp.example.com');
    expect(field(r.message.fields, 'destination')).toBe('https://idp.example.com/sso');
    expect(field(r.message.fields, 'acsUrl')).toBe('https://sp.example.com/acs');
    expect(field(r.message.fields, 'nameIdPolicy')).toContain('emailAddress');
  });

  it('POST: corpo del modulo, base64 nudo (anche URL-encoded e a righe) e campo HTML', () => {
    const value = b64(response(assertion('_a1')));
    for (const input of [
      `SAMLResponse=${encodeURIComponent(value)}&RelayState=x`,
      value,
      encodeURIComponent(value),
      value.replace(/.{76}/g, '$&\n'),
      `<form><input type="hidden" name="SAMLResponse" value="${value.replaceAll('+', '&#x2b;').replaceAll('=', '&#61;')}"/></form>`,
    ]) {
      const r = ok(decodeSaml(input, NOW));
      expect(r.envelope.binding).toBe('post');
      expect(r.message.type).toBe('Response');
    }
  });

  it('XML in chiaro, formattato su più righe', () => {
    const r = ok(decodeSaml(REQUEST, NOW));
    expect(r.envelope.binding).toBe('xml');
    expect(r.pretty).toContain('\n  <saml:Issuer>https://sp.example.com</saml:Issuer>\n');
  });

  it('errori', () => {
    expect(error('   ')).toBe('no-message');
    expect(error('https://example.com/?a=1')).toBe('no-message');
    expect(error('SAMLRequest=%E0%A4%A')).toBe('bad-url');
    expect(error('non è base64!')).toBe('bad-base64');
    expect(error(b64('ciao mondo'))).toBe('bad-data');
    expect(error(deflated(REQUEST).slice(0, 40))).toBe('bad-data');
    expect(error(deflated('<a>' + 'x'.repeat(3 * 1024 * 1024) + '</a>'))).toBe('too-big');
    expect(error('x'.repeat(MAX_INPUT_CHARS + 1))).toBe('too-large');
    expect(error('<a><b></a>')).toBe('bad-xml');
    expect(error('<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>')).toBe('doctype');
  });
});

describe('saml-decoder: messaggio', () => {
  it('asserzione: soggetto, destinatario, scadenze, attributi', () => {
    const r = ok(decodeSaml(response(assertion('_a1', signature('#_a1'))), NOW));
    expect(field(r.message.fields, 'status')).toBe('Success');
    const a = r.message.assertions[0];
    expect(field(a.fields, 'nameId')).toBe('mario@example.com');
    expect(field(a.fields, 'recipient')).toBe('https://sp.example.com/acs');
    expect(field(a.fields, 'sessionIndex')).toBe('_s1');
    expect(a.audiences).toEqual(['https://sp.example.com']);
    expect(a.conditions?.status).toBe('valid');
    expect(a.confirmation?.status).toBe('expired');
    expect(a.attributes).toEqual([
      { name: 'urn:oid:2.5.4.42', friendlyName: 'givenName', values: ['Mario'] },
      { name: 'groups', friendlyName: '', values: ['admin', 'dev'] },
    ]);
    expect(a.signature).toEqual({ method: 'rsa-sha256', digest: 'sha256', weak: false, coversParent: true, certificate: true });
    expect(r.message.signature).toBeNull();
    expect(r.message.warnings).toEqual([]);
  });

  it('avvisi: non firmato, SHA-1, riferimento sbagliato, più asserzioni, ID ripetuti, cifrato', () => {
    const warnings = (xml: string) => ok(decodeSaml(xml, NOW)).message.warnings;
    expect(warnings(response(assertion('_a1')))).toEqual(['unsigned']);
    expect(warnings(response(assertion('_a1', signature('#_a1', 'http://www.w3.org/2000/09/xmldsig#rsa-sha1'))))).toEqual(['weak']);
    expect(warnings(response(assertion('_a1', signature('#_altro'))))).toEqual(['reference']);
    expect(warnings(response(assertion('_a1', signature('#_a1')) + assertion('_a1')))).toEqual(['multiple', 'duplicateId']);
    expect(warnings(response('<saml:EncryptedAssertion/>'))).toEqual(['unsigned', 'encrypted']);
    expect(warnings('<a/>')).toEqual(['notSaml2', 'unsigned']);
  });

  it('istanti e finestre di validità', () => {
    expect(parseInstant('2026-12-07T10:00:00')).toBe(NOW);
    expect(parseInstant('2026-12-07T11:00:00.000+01:00')).toBe(NOW);
    expect(parseInstant('07/12/2026')).toBeNull();
    expect(timeStatus('', '2026-12-07T10:00:00Z', NOW)).toBe('expired');
    expect(timeStatus('2026-12-07T10:00:00Z', '', NOW)).toBe('valid');
    expect(timeStatus('2026-12-07T10:00:01Z', '', NOW)).toBe('not-yet');
    expect(timeStatus('ieri', '', NOW)).toBe('invalid');
  });
});
