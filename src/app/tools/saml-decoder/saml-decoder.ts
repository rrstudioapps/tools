// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { Inflate } from 'fflate';
import { tryBase64ToBytes } from '../../shared/base64';
import { formatNodes, normalizeNewlines, parseXml } from '../xml-formatter/xml';

/** Limiti: testo incollato e XML decompresso (difesa dalle «zip bomb»). */
export const MAX_INPUT_CHARS = 1_500_000;
export const MAX_XML_BYTES = 2 * 1024 * 1024;

const NS_PROTOCOL = 'urn:oasis:names:tc:SAML:2.0:protocol';
const NS_ASSERTION = 'urn:oasis:names:tc:SAML:2.0:assertion';
const NS_DSIG = 'http://www.w3.org/2000/09/xmldsig#';

export type SamlError = 'too-large' | 'bad-url' | 'no-message' | 'bad-base64' | 'bad-data' | 'too-big' | 'doctype' | 'bad-xml';

/** `redirect` = base64 + deflate (parametro nell'URL); `post` = solo base64; `xml` = XML già in chiaro. */
export type Binding = 'redirect' | 'post' | 'xml';

export interface Envelope {
  binding: Binding;
  param: 'SAMLRequest' | 'SAMLResponse' | null;
  relayState: string;
  /** Firma del binding Redirect, nei parametri dell'URL. */
  sigAlg: string;
  urlSignature: boolean;
  xml: string;
}

export type TimeStatus = 'valid' | 'expired' | 'not-yet' | 'invalid';

export interface Field {
  /** Suffisso della chiave `sam.f.<id>`. */
  id: string;
  value: string;
}

export interface TimeWindow {
  notBefore: string;
  notOnOrAfter: string;
  status: TimeStatus;
}

export interface SignatureInfo {
  method: string;
  digest: string;
  /** SHA-1 o MD5. */
  weak: boolean;
  /** Il riferimento della firma punta all'elemento che la contiene (URI vuoto = documento intero). */
  coversParent: boolean;
  certificate: boolean;
}

export interface Attribute {
  name: string;
  friendlyName: string;
  values: string[];
}

export interface Assertion {
  fields: Field[];
  conditions: TimeWindow | null;
  confirmation: TimeWindow | null;
  audiences: string[];
  attributes: Attribute[];
  encryptedAttributes: number;
  signature: SignatureInfo | null;
}

export type Warning = 'notSaml2' | 'unsigned' | 'multiple' | 'duplicateId' | 'reference' | 'weak' | 'encrypted';

export interface SamlMessage {
  type: string;
  fields: Field[];
  signature: SignatureInfo | null;
  assertions: Assertion[];
  encryptedAssertions: number;
  warnings: Warning[];
}

export type DecodeResult =
  | { ok: true; envelope: Envelope; message: SamlMessage; pretty: string }
  | { ok: false; error: SamlError };

class SamlFail extends Error {
  constructor(readonly code: SamlError) {
    super(code);
  }
}

// ---------- busta: URL, modulo, base64, deflate ----------

function decodeParam(value: string): string {
  try {
    // il «+» resta «+»: nel base64 è un carattere valido, non uno spazio
    return decodeURIComponent(value);
  } catch {
    throw new SamlFail('bad-url');
  }
}

function inflateCapped(data: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [];
  let total = 0;
  const inflate = new Inflate((chunk) => {
    total += chunk.length;
    if (total > MAX_XML_BYTES) throw new SamlFail('too-big');
    chunks.push(chunk);
  });
  const STEP = 4096;
  try {
    for (let i = 0; i < data.length; i += STEP) inflate.push(data.subarray(i, i + STEP), i + STEP >= data.length);
  } catch (e) {
    throw e instanceof SamlFail ? e : new SamlFail('bad-data');
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function looksXml(bytes: Uint8Array): boolean {
  let i = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  while (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d) i++;
  return bytes[i] === 0x3c;
}

function fromBase64(value: string): { xml: string; compressed: boolean } {
  const bytes = tryBase64ToBytes(value);
  if (!bytes) throw new SamlFail('bad-base64');
  const compressed = !looksXml(bytes);
  const data = compressed ? inflateCapped(bytes) : bytes;
  if (!looksXml(data)) throw new SamlFail('bad-data');
  return { xml: new TextDecoder().decode(data), compressed };
}

function htmlEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]{1,6});/gi, (all, h: string) => (parseInt(h, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(h, 16)) : all))
    .replace(/&#(\d{1,7});/g, (all, d: string) => (Number(d) <= 0x10ffff ? String.fromCodePoint(Number(d)) : all))
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** Valore di un campo nascosto in un modulo HTML (binding POST). */
function formValue(html: string, name: string): string | null {
  for (const tag of html.match(/<input\b[^>]*>/gi) ?? []) {
    if (!new RegExp(`\\bname\\s*=\\s*["']${name}["']`, 'i').test(tag)) continue;
    const v = /\bvalue\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (v) return htmlEntities(v[1] ?? v[2]);
  }
  return null;
}

/** Riconosce che cosa è stato incollato e ricava l'XML. */
export function readEnvelope(input: string): Envelope {
  if (input.length > MAX_INPUT_CHARS) throw new SamlFail('too-large');
  const text = input.replace(/^\uFEFF/, '').trim();
  const env: Envelope = { binding: 'post', param: null, relayState: '', sigAlg: '', urlSignature: false, xml: '' };
  if (text === '') throw new SamlFail('no-message');

  if (text.startsWith('<')) {
    for (const name of ['SAMLResponse', 'SAMLRequest'] as const) {
      const value = formValue(text, name);
      if (value === null) continue;
      const d = fromBase64(value);
      return { ...env, param: name, relayState: formValue(text, 'RelayState') ?? '', binding: d.compressed ? 'redirect' : 'post', xml: d.xml };
    }
    if (text.length > MAX_XML_BYTES) throw new SamlFail('too-big');
    return { ...env, binding: 'xml', xml: text };
  }

  const found = /(?:^|[?&#])(?:SAMLRequest|SAMLResponse)=/.exec(text);
  if (found) {
    // da un URL si tiene solo la parte dopo «?», senza il frammento
    const q = text.lastIndexOf('?', found.index);
    const query = text.slice(q >= 0 ? q + 1 : 0).replace(/#[^&]*$/, '');
    const params = new Map<string, string>();
    for (const part of query.split('&')) {
      const eq = part.indexOf('=');
      if (eq > 0) params.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
    }
    const name = params.has('SAMLResponse') ? 'SAMLResponse' : 'SAMLRequest';
    const d = fromBase64(decodeParam(params.get(name) ?? '').replace(/\s+/g, ''));
    return {
      binding: d.compressed ? 'redirect' : 'post',
      param: name,
      relayState: decodeParam(params.get('RelayState') ?? ''),
      sigAlg: decodeParam(params.get('SigAlg') ?? ''),
      urlSignature: (params.get('Signature') ?? '') !== '',
      xml: d.xml,
    };
  }

  if (/\sSAML(?:Request|Response)\b|:\/\//.test(text)) throw new SamlFail('no-message');
  const d = fromBase64((text.includes('%') ? decodeParam(text) : text).replace(/\s+/g, ''));
  return { ...env, binding: d.compressed ? 'redirect' : 'post', xml: d.xml };
}

// ---------- lettura del messaggio ----------

function children(el: Element, ns: string, name: string): Element[] {
  return Array.from(el.children).filter((c) => c.localName === name && c.namespaceURI === ns);
}

function child(el: Element | undefined, ns: string, name: string): Element | undefined {
  return el ? children(el, ns, name)[0] : undefined;
}

const textOf = (el: Element | undefined): string => el?.textContent?.trim() ?? '';
const attr = (el: Element | undefined, name: string): string => el?.getAttribute(name) ?? '';

function push(fields: Field[], id: string, value: string): void {
  if (value !== '') fields.push({ id, value });
}

/** Istante xs:dateTime; senza fuso vale UTC, come richiede SAML. */
export function parseInstant(value: string): number | null {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?)(Z|[+-]\d\d:\d\d)?$/.exec(value.trim());
  if (!m) return null;
  const t = Date.parse(m[1] + (m[2] ?? 'Z'));
  return Number.isNaN(t) ? null : t;
}

/** `NotOnOrAfter` è escluso: in quell'istante è già scaduto. */
export function timeStatus(notBefore: string, notOnOrAfter: string, now: number): TimeStatus {
  const from = notBefore ? parseInstant(notBefore) : -Infinity;
  const to = notOnOrAfter ? parseInstant(notOnOrAfter) : Infinity;
  if (from === null || to === null) return 'invalid';
  if (now >= to) return 'expired';
  return now < from ? 'not-yet' : 'valid';
}

function timeWindow(el: Element | undefined, now: number): TimeWindow | null {
  const notBefore = attr(el, 'NotBefore');
  const notOnOrAfter = attr(el, 'NotOnOrAfter');
  return notBefore || notOnOrAfter ? { notBefore, notOnOrAfter, status: timeStatus(notBefore, notOnOrAfter, now) } : null;
}

/** Ultima parte di un URI di algoritmo (`…#rsa-sha256` → `rsa-sha256`). */
export function shortAlgorithm(uri: string): string {
  return uri.slice(Math.max(uri.lastIndexOf('#'), uri.lastIndexOf('/')) + 1);
}

function signatureOf(el: Element): SignatureInfo | null {
  const sig = child(el, NS_DSIG, 'Signature');
  if (!sig) return null;
  const info = child(sig, NS_DSIG, 'SignedInfo');
  const refs = info ? children(info, NS_DSIG, 'Reference') : [];
  const method = shortAlgorithm(attr(child(info, NS_DSIG, 'SignatureMethod'), 'Algorithm'));
  const digest = shortAlgorithm(attr(child(refs[0], NS_DSIG, 'DigestMethod'), 'Algorithm'));
  const uri = refs[0]?.getAttribute('URI') ?? null;
  const id = attr(el, 'ID') || attr(el, 'AssertionID');
  const isRoot = el === el.ownerDocument.documentElement;
  return {
    method,
    digest,
    weak: /sha1$|md5$/i.test(method) || /sha1$|md5$/i.test(digest),
    coversParent: refs.length === 1 && ((uri === '' && isRoot) || (id !== '' && uri === '#' + id)),
    certificate: sig.getElementsByTagNameNS(NS_DSIG, 'X509Certificate').length > 0,
  };
}

function readAssertion(el: Element, now: number): Assertion {
  const fields: Field[] = [];
  const subject = child(el, NS_ASSERTION, 'Subject');
  const nameId = child(subject, NS_ASSERTION, 'NameID');
  const confirmation = child(subject, NS_ASSERTION, 'SubjectConfirmation');
  const data = child(confirmation, NS_ASSERTION, 'SubjectConfirmationData');
  const conditions = child(el, NS_ASSERTION, 'Conditions');

  push(fields, 'id', attr(el, 'ID'));
  push(fields, 'issuer', textOf(child(el, NS_ASSERTION, 'Issuer')));
  push(fields, 'issueInstant', attr(el, 'IssueInstant'));
  push(fields, 'nameId', textOf(nameId));
  push(fields, 'nameIdFormat', attr(nameId, 'Format'));
  if (child(subject, NS_ASSERTION, 'EncryptedID')) push(fields, 'nameId', '(EncryptedID)');
  push(fields, 'method', attr(confirmation, 'Method'));
  push(fields, 'recipient', attr(data, 'Recipient'));
  push(fields, 'inResponseTo', attr(data, 'InResponseTo'));
  for (const authn of children(el, NS_ASSERTION, 'AuthnStatement')) {
    push(fields, 'authnInstant', attr(authn, 'AuthnInstant'));
    push(fields, 'sessionIndex', attr(authn, 'SessionIndex'));
    push(fields, 'sessionEnd', attr(authn, 'SessionNotOnOrAfter'));
    const context = child(authn, NS_ASSERTION, 'AuthnContext');
    push(fields, 'authnContext', textOf(child(context, NS_ASSERTION, 'AuthnContextClassRef')));
  }

  const audiences: string[] = [];
  for (const r of conditions ? children(conditions, NS_ASSERTION, 'AudienceRestriction') : []) {
    audiences.push(...children(r, NS_ASSERTION, 'Audience').map(textOf));
  }

  const attributes: Attribute[] = [];
  let encryptedAttributes = 0;
  for (const statement of children(el, NS_ASSERTION, 'AttributeStatement')) {
    encryptedAttributes += children(statement, NS_ASSERTION, 'EncryptedAttribute').length;
    for (const a of children(statement, NS_ASSERTION, 'Attribute')) {
      attributes.push({
        name: attr(a, 'Name'),
        friendlyName: attr(a, 'FriendlyName'),
        values: children(a, NS_ASSERTION, 'AttributeValue').map(textOf),
      });
    }
  }

  return {
    fields,
    conditions: timeWindow(conditions, now),
    confirmation: timeWindow(data, now),
    audiences,
    attributes,
    encryptedAttributes,
    signature: signatureOf(el),
  };
}

/** Legge l'XML con DOMParser (solo nel browser). */
export function readMessage(xml: string, now: number): SamlMessage {
  // SAML vieta le DTD: rifiutarle evita anche le espansioni di entità
  if (/<!DOCTYPE/i.test(xml)) throw new SamlFail('doctype');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (!root || doc.getElementsByTagName('parsererror').length > 0) throw new SamlFail('bad-xml');

  const fields: Field[] = [];
  push(fields, 'id', attr(root, 'ID'));
  push(fields, 'version', attr(root, 'Version'));
  push(fields, 'issueInstant', attr(root, 'IssueInstant'));
  push(fields, 'issuer', textOf(child(root, NS_ASSERTION, 'Issuer')));
  push(fields, 'destination', attr(root, 'Destination'));
  push(fields, 'inResponseTo', attr(root, 'InResponseTo'));
  push(fields, 'acsUrl', attr(root, 'AssertionConsumerServiceURL'));
  push(fields, 'protocolBinding', attr(root, 'ProtocolBinding'));
  push(fields, 'forceAuthn', attr(root, 'ForceAuthn'));
  push(fields, 'isPassive', attr(root, 'IsPassive'));
  push(fields, 'nameIdPolicy', attr(child(root, NS_PROTOCOL, 'NameIDPolicy'), 'Format'));
  const requested = child(root, NS_PROTOCOL, 'RequestedAuthnContext');
  for (const c of requested ? children(requested, NS_ASSERTION, 'AuthnContextClassRef') : []) push(fields, 'authnContext', textOf(c));
  if (root.namespaceURI === NS_PROTOCOL) {
    push(fields, 'nameId', textOf(child(root, NS_ASSERTION, 'NameID')));
    push(fields, 'sessionIndex', children(root, NS_PROTOCOL, 'SessionIndex').map(textOf).join(', '));
  }
  const status = child(root, NS_PROTOCOL, 'Status');
  // i codici di stato sono annidati: principale e poi di dettaglio
  for (let code = child(status, NS_PROTOCOL, 'StatusCode'); code; code = child(code, NS_PROTOCOL, 'StatusCode')) {
    push(fields, 'status', attr(code, 'Value').replace(/^urn:oasis:names:tc:SAML:2\.0:status:/, ''));
  }
  push(fields, 'statusMessage', textOf(child(status, NS_PROTOCOL, 'StatusMessage')));

  const isAssertion = root.localName === 'Assertion' && root.namespaceURI === NS_ASSERTION;
  const list = isAssertion ? [root] : children(root, NS_ASSERTION, 'Assertion');
  const assertions = list.map((a) => readAssertion(a, now));
  const encryptedAssertions = children(root, NS_ASSERTION, 'EncryptedAssertion').length;
  const signature = isAssertion ? null : signatureOf(root);

  const warnings: Warning[] = [];
  if (root.namespaceURI !== NS_PROTOCOL && !isAssertion) warnings.push('notSaml2');
  const signatures = [signature, ...assertions.map((a) => a.signature)].filter((s): s is SignatureInfo => s !== null);
  if (signatures.length === 0) warnings.push('unsigned');
  if (signatures.some((s) => !s.coversParent)) warnings.push('reference');
  if (signatures.some((s) => s.weak)) warnings.push('weak');
  if (doc.getElementsByTagNameNS(NS_ASSERTION, 'Assertion').length + encryptedAssertions > 1) warnings.push('multiple');
  const ids = Array.from(doc.getElementsByTagName('*'), (e) => e.getAttribute('ID')).filter((v): v is string => v !== null);
  if (new Set(ids).size !== ids.length) warnings.push('duplicateId');
  if (encryptedAssertions > 0) warnings.push('encrypted');

  return { type: root.localName, fields, signature, assertions, encryptedAssertions, warnings };
}

/** XML con a capo e rientri (solo per la lettura: cambia gli spazi, quindi invalida le firme). */
export function prettyXml(xml: string): string {
  const parsed = parseXml(normalizeNewlines(xml));
  return parsed.ok ? formatNodes(parsed.nodes, { indent: 2, keepComments: true }) : xml;
}

export function decodeSaml(input: string, now: number): DecodeResult {
  try {
    const envelope = readEnvelope(input);
    const message = readMessage(envelope.xml, now);
    return { ok: true, envelope, message, pretty: prettyXml(envelope.xml) };
  } catch (e) {
    return { ok: false, error: e instanceof SamlFail ? e.code : 'bad-xml' };
  }
}
