// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { bytesToBase64 } from '../../shared/base64';

/** Direttive proposte dal costruttore, nell'ordine in cui escono. */
export const BUILDER_DIRECTIVES = [
  'default-src', 'script-src', 'style-src', 'img-src', 'connect-src', 'font-src', 'media-src', 'object-src',
  'frame-src', 'worker-src', 'manifest-src', 'base-uri', 'form-action', 'frame-ancestors', 'report-uri', 'report-to',
] as const;

export const UPGRADE = 'upgrade-insecure-requests';

/** Valori del costruttore: nome direttiva → sorgenti separate da spazi (vuoto = direttiva assente). */
export type Values = Record<string, string>;

export interface Preset {
  values: Values;
  upgrade: boolean;
}

export type PresetId = 'balanced' | 'strict' | 'api';

export const PRESETS: Record<PresetId, Preset> = {
  balanced: {
    values: {
      'default-src': "'self'", 'img-src': "'self' data:", 'object-src': "'none'", 'base-uri': "'self'",
      'form-action': "'self'", 'frame-ancestors': "'none'",
    },
    upgrade: true,
  },
  strict: {
    values: {
      'default-src': "'none'", 'script-src': "'self'", 'style-src': "'self'", 'img-src': "'self'", 'connect-src': "'self'",
      'font-src': "'self'", 'base-uri': "'none'", 'form-action': "'self'", 'frame-ancestors': "'none'",
    },
    upgrade: true,
  },
  api: {
    values: { 'default-src': "'none'", 'base-uri': "'none'", 'form-action': "'none'", 'frame-ancestors': "'none'" },
    upgrade: false,
  },
};

/** Caratteri che romperebbero la policy o la riga di configurazione: separatori, virgolette, barra rovesciata, non ASCII. */
export function validValue(value: string): boolean {
  return /^[\t\n\r\x20-\x7e]*$/.test(value) && !/[;,"\\]/.test(value);
}

export interface Built {
  policy: string;
  /** Direttive escluse perché contengono caratteri non ammessi. */
  invalid: string[];
}

export function buildPolicy(values: Values, upgrade: boolean): Built {
  const parts: string[] = [];
  const invalid: string[] = [];
  const known = BUILDER_DIRECTIVES as readonly string[];
  const names = [...known, ...Object.keys(values).filter((n) => !known.includes(n))];
  for (const name of names) {
    const value = values[name] ?? '';
    if (!value.trim()) continue;
    if (!validValue(value)) invalid.push(name);
    else parts.push(`${name} ${value.trim().split(/\s+/).join(' ')}`);
  }
  if (upgrade) parts.push(UPGRADE);
  return { policy: parts.join('; '), invalid };
}

export type Format = 'header' | 'meta' | 'nginx' | 'apache';
export const FORMATS: readonly Format[] = ['header', 'meta', 'nginx', 'apache'];
/** Direttive che il browser ignora quando la policy sta in un tag meta. */
export const META_IGNORED = ['frame-ancestors', 'report-uri', 'sandbox'];

export interface Formatted {
  text: string;
  /** Direttive tolte perché in un meta non valgono. */
  removed: string[];
  /** Il tag meta non ammette la modalità Report-Only. */
  unsupported: boolean;
}

export function formatPolicy(policy: string, format: Format, reportOnly: boolean): Formatted {
  const none: Formatted = { text: '', removed: [], unsupported: false };
  if (!policy) return none;
  const header = reportOnly ? 'Content-Security-Policy-Report-Only' : 'Content-Security-Policy';
  switch (format) {
    case 'header':
      return { ...none, text: `${header}: ${policy}` };
    case 'nginx':
      // «$» avvierebbe una variabile di nginx: in un indirizzo si può scrivere come %24
      return { ...none, text: `add_header ${header} "${policy.replaceAll('$', () => '%24')}" always;` };
    case 'apache':
      // in Header «%» introduce un formato: va raddoppiato
      return { ...none, text: `Header always set ${header} "${policy.replaceAll('%', '%%')}"` };
    case 'meta': {
      if (reportOnly) return { ...none, unsupported: true };
      const removed: string[] = [];
      const kept = policy.split('; ').filter((part) => {
        const name = part.split(' ')[0]!;
        if (!META_IGNORED.includes(name)) return true;
        removed.push(name);
        return false;
      });
      const content = kept.join('; ').replaceAll('&', '&amp;');
      return { text: content ? `<meta http-equiv="Content-Security-Policy" content="${content}">` : '', removed, unsupported: false };
    }
  }
}

export interface Extracted {
  policy: string;
  source: 'raw' | 'header' | 'meta' | 'nginx' | 'apache';
  reportOnly: boolean;
  /** Vero se c'erano più policy: si analizza solo la prima. */
  multiple: boolean;
}

const decodeEntities = (s: string): string =>
  s.replace(/&(?:#39|#x27|apos);/gi, "'").replace(/&quot;/gi, '"').replace(/&amp;/gi, '&');

/** Riconosce la policy dentro un'intestazione, un tag meta, una riga nginx o Apache, oppure da sola. */
export function extractPolicy(input: string): Extracted {
  const found: Omit<Extracted, 'multiple'>[] = [];
  for (const [tag] of input.matchAll(/<meta\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    const kind = /http-equiv\s*=\s*["']?content-security-policy(-report-only)?(?![\w-])/i.exec(tag);
    const content = /\scontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
    if (kind && content) found.push({ policy: decodeEntities(content[1] ?? content[2] ?? ''), source: 'meta', reportOnly: !!kind[1] });
  }
  if (!found.length) {
    for (const m of input.matchAll(/add_header\s+Content-Security-Policy(-Report-Only)?\s+"([^"]*)"/gi)) {
      found.push({ policy: m[2]!, source: 'nginx', reportOnly: !!m[1] });
    }
    for (const m of input.matchAll(/Header\s+(?:always\s+)?(?:set|add|append)\s+Content-Security-Policy(-Report-Only)?\s+"([^"]*)"/gi)) {
      found.push({ policy: m[2]!.replaceAll('%%', '%'), source: 'apache', reportOnly: !!m[1] });
    }
  }
  if (!found.length) {
    for (const m of input.matchAll(/^[ \t]*Content-Security-Policy(-Report-Only)?[ \t]*:(.*)$/gim)) {
      found.push({ policy: m[2]!, source: 'header', reportOnly: !!m[1] });
    }
  }
  const first = found[0] ?? { policy: input, source: 'raw' as const, reportOnly: false };
  // la virgola separa policy diverse nella stessa intestazione
  const list = first.policy.split(',').filter((p) => p.trim());
  return { ...first, policy: (list[0] ?? '').trim(), multiple: found.length > 1 || list.length > 1 };
}

export interface Parsed {
  directives: Map<string, string[]>;
  /** Direttive ripetute: il browser tiene solo la prima. */
  duplicates: string[];
}

export function parsePolicy(policy: string): Parsed {
  const directives = new Map<string, string[]>();
  const duplicates: string[] = [];
  for (const part of policy.split(';')) {
    const [raw, ...values] = part.split(/[\t\n\f\r ]+/).filter(Boolean);
    if (!raw) continue;
    const name = raw.toLowerCase();
    if (directives.has(name)) duplicates.push(name);
    else directives.set(name, values);
  }
  return { directives, duplicates };
}

/** Policy letta → campi del costruttore (le direttive senza valore, tranne upgrade, non hanno un campo). */
export function toBuilder(policy: string): Preset {
  const { directives } = parsePolicy(policy);
  const values: Values = {};
  for (const [name, list] of directives) {
    if (name !== UPGRADE && list.length && /^[a-z][a-z0-9-]*$/.test(name)) values[name] = list.join(' ');
  }
  return { values, upgrade: directives.has(UPGRADE) };
}

export type Level = 'high' | 'medium' | 'low' | 'info';
export interface Finding {
  level: Level;
  code: string;
  d: string;
  v: string;
}

const SOURCE_DIRECTIVES = [
  'default-src', 'script-src', 'script-src-elem', 'script-src-attr', 'style-src', 'style-src-elem', 'style-src-attr', 'img-src',
  'connect-src', 'font-src', 'media-src', 'object-src', 'frame-src', 'child-src', 'worker-src', 'manifest-src', 'base-uri',
  'form-action', 'frame-ancestors', 'fenced-frame-src',
];
const DEPRECATED = ['block-all-mixed-content', 'plugin-types', 'referrer', 'reflected-xss', 'prefetch-src'];
const KNOWN = [
  ...SOURCE_DIRECTIVES, ...DEPRECATED, UPGRADE, 'report-uri', 'report-to', 'sandbox', 'require-trusted-types-for', 'trusted-types', 'webrtc',
];
const KEYWORD = /^(self|none|unsafe-inline|unsafe-eval|wasm-unsafe-eval|unsafe-hashes|strict-dynamic|report-sample)$|^(nonce|sha256|sha384|sha512)-/i;
const QUOTED =
  /^'(self|none|unsafe-inline|unsafe-eval|wasm-unsafe-eval|unsafe-hashes|strict-dynamic|report-sample|inline-speculation-rules|(nonce|sha256|sha384|sha512)-[A-Za-z0-9+/_-]+={0,2})'$/i;
const HASH_OR_NONCE = /^'(nonce|sha256|sha384|sha512)-/i;
const ORDER: Record<Level, number> = { high: 0, medium: 1, low: 2, info: 3 };

export function analyzePolicy(parsed: Parsed, context: { meta?: boolean; reportOnly?: boolean } = {}): Finding[] {
  const { directives } = parsed;
  const out: Finding[] = [];
  const add = (level: Level, code: string, d = '', v = ''): void => {
    if (!out.some((f) => f.code === code && f.d === d && f.v === v)) out.push({ level, code, d, v });
  };
  if (!directives.size) return [{ level: 'high', code: 'empty', d: '', v: '' }];
  const lower = (name: string): string[] => (directives.get(name) ?? []).map((t) => t.toLowerCase());

  for (const d of parsed.duplicates) add('low', 'duplicate', d);
  for (const [d, values] of directives) {
    if (!KNOWN.includes(d)) add('low', 'unknown', d);
    if (DEPRECATED.includes(d)) add('low', 'deprecated', d);
    if (!SOURCE_DIRECTIVES.includes(d)) continue;
    for (const v of values) {
      if (KEYWORD.test(v)) add('high', 'unquoted', d, v);
      else if (v.startsWith("'") && !QUOTED.test(v)) add('low', 'badQuoted', d, v);
      const nonce = /^'nonce-([^']*)'$/i.exec(v);
      if (nonce && nonce[1]!.replace(/=+$/, '').length < 22) add('low', 'weakNonce', d, v);
    }
    if (values.length > 1 && lower(d).includes("'none'")) add('low', 'noneMixed', d);
  }

  // script: la direttiva effettiva più le eventuali varianti per elementi e attributi
  const scripts = [directives.has('script-src') ? 'script-src' : 'default-src', 'script-src-elem', 'script-src-attr'].filter((d) =>
    directives.has(d),
  );
  if (!directives.has('default-src')) add('medium', 'noDefault');
  if (!directives.has('script-src') && !directives.has('default-src')) add('high', 'noScript');
  for (const d of scripts) {
    const values = lower(d);
    const hashed = values.some((v) => HASH_OR_NONCE.test(v));
    const strict = values.includes("'strict-dynamic'");
    if (values.includes("'unsafe-inline'")) {
      if (hashed || strict) add('info', 'inlineIgnored', d);
      else add('high', 'unsafeInline', d);
    }
    if (values.includes("'unsafe-eval'")) add('medium', 'unsafeEval', d);
    if (strict) {
      // con strict-dynamic il browser ignora host e schemi
      if (hashed) add('info', 'strictDynamic', d);
      else add('medium', 'strictAlone', d);
      continue;
    }
    for (const v of values) {
      if (v === '*' || v === 'http:' || v === 'https:') add('high', 'scriptWild', d, v);
      else if (v === 'data:') add('high', 'scriptData', d, v);
      else if (v === 'blob:') add('medium', 'scriptBlob', d, v);
      else if (v.startsWith('http://')) add('medium', 'insecure', d, v);
    }
  }

  const object = directives.has('object-src') ? 'object-src' : 'default-src';
  if (!directives.has(object)) add('high', 'noObject');
  else if (lower(object).join(' ') !== "'none'" && directives.get(object)!.length) add('medium', 'objectOpen', object);

  if (!directives.has('base-uri')) add('medium', 'noBase');
  if (!directives.has('form-action')) add('low', 'noForm');
  if (!directives.has('frame-ancestors') && !context.meta) add('medium', 'noFrame');

  const style = directives.has('style-src') ? 'style-src' : 'default-src';
  for (const d of [style, 'style-src-elem', 'style-src-attr']) {
    const values = lower(d);
    if (values.includes("'unsafe-inline'") && !values.some((v) => HASH_OR_NONCE.test(v))) add('low', 'styleInline', d);
  }

  for (const d of directives.keys()) {
    if (!SOURCE_DIRECTIVES.includes(d) || scripts.includes(d)) continue;
    for (const v of lower(d)) {
      if (v === '*') add('medium', 'wildcard', d, v);
      else if (v === 'http:' || v.startsWith('http://')) add('medium', 'insecure', d, v);
      else if (v === 'https:') add('low', 'broad', d, v);
    }
  }

  if (context.meta) {
    for (const d of META_IGNORED) if (directives.has(d)) add('medium', 'metaIgnored', d);
    if (context.reportOnly) add('medium', 'metaReportOnly');
  } else if (context.reportOnly) {
    add('info', 'reportOnly');
  }
  if (directives.has('report-uri') && !directives.has('report-to')) add('info', 'reportUri', 'report-uri');
  return out.sort((a, b) => ORDER[a.level] - ORDER[b.level]);
}

export type Algorithm = 'sha256' | 'sha384' | 'sha512';
export const ALGORITHMS: readonly Algorithm[] = ['sha256', 'sha384', 'sha512'];
export const MAX_HASH_INPUT = 500_000;

export interface Inline {
  kind: 'script' | 'style';
  content: string;
}

/**
 * Se il testo contiene tag <script> o <style> restituisce il contenuto di quelli inline; altrimenti tutto il testo
 * come script. Le fine riga diventano LF, come fa il parser HTML prima che il browser calcoli l'hash.
 */
export function extractInline(input: string): Inline[] {
  const text = input.replace(/\r\n?/g, '\n');
  if (!text) return [];
  if (!/^\s*<[!a-z]/i.test(text)) return [{ kind: 'script', content: text }];
  const out: Inline[] = [];
  const tags = /<!--[\s\S]*?-->|<(script|style)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)<\/\1(?=[\s/>])[^>]*>/gi;
  for (const m of text.matchAll(tags)) {
    if (!m[1]) continue;
    const kind = m[1].toLowerCase() as Inline['kind'];
    const attrs = m[2]!;
    if (kind === 'script') {
      if (/(^|\s)src\s*=/i.test(attrs)) continue;
      // i blocchi di dati (JSON, template) non vengono eseguiti e non servono hash
      const type = /(?:^|\s)type\s*=\s*["']?([^"'\s>]*)/i.exec(attrs)?.[1]?.toLowerCase();
      if (type && !/^(module|importmap|speculationrules|(text|application)\/(x-)?(java|ecma)script)$/.test(type)) continue;
    }
    if (m[3]) out.push({ kind, content: m[3] });
  }
  return out;
}

/** Sorgente CSP ('sha256-…') del contenuto esatto, in UTF-8. */
export async function cspHash(content: string, algorithm: Algorithm): Promise<string> {
  const digest = await crypto.subtle.digest(`SHA-${algorithm.slice(3)}`, new TextEncoder().encode(content));
  return `'${algorithm}-${bytesToBase64(new Uint8Array(digest))}'`;
}

/**
 * Aggiunge un hash a un campo del costruttore, al posto di 'none'; se il campo è vuoto parte da 'self' per non
 * bloccare i file del sito.
 */
export function addSource(values: Values, directive: string, source: string): Values {
  const before = (values[directive] ?? '').split(/\s+/).filter(Boolean);
  const list = before.length ? before.filter((v) => v !== "'none'") : ["'self'"];
  if (!list.includes(source)) list.push(source);
  return { ...values, [directive]: list.join(' ') };
}
