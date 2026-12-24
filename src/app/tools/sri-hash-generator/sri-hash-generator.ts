// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Subresource Integrity (W3C SRI): impronte sha256/384/512 in Base64, attributo `integrity`,
 * tag `<script>`/`<link>` pronti e verifica di un attributo già scritto.
 */
import { digest, toBase64 } from '../hash-generator/hash';

export const SRI_ALGOS = ['sha256', 'sha384', 'sha512'] as const;
export type SriAlgo = (typeof SRI_ALGOS)[number];
export type SriHashes = Record<SriAlgo, string>;

export const TAG_KINDS = ['script', 'module', 'style', 'preload', 'modulepreload'] as const;
export type TagKind = (typeof TAG_KINDS)[number];
export const CROSS_ORIGINS = ['anonymous', 'use-credentials', 'none'] as const;
export type CrossOrigin = (typeof CROSS_ORIGINS)[number];

export const MAX_TEXT = 1_000_000;
export const MAX_FILE_BYTES = 100 * 1024 * 1024;

/** Le tre impronte dei byte, in Base64. */
export async function sriHashes(data: Uint8Array): Promise<SriHashes> {
  const [sha256, sha384, sha512] = await Promise.all(SRI_ALGOS.map(async (a) => toBase64(await digest(a, data))));
  return { sha256, sha384, sha512 };
}

/** Valore dell'attributo `integrity`: le impronte scelte, dalla più debole alla più forte. */
export function integrityValue(hashes: SriHashes, chosen: readonly SriAlgo[]): string {
  return SRI_ALGOS.filter((a) => chosen.includes(a))
    .map((a) => `${a}-${hashes[a]}`)
    .join(' ');
}

const attr = (value: string): string => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Tag HTML pronto. Per il preload, `as` è dedotto dall'estensione dell'indirizzo (.css: style). */
export function buildTag(kind: TagKind, url: string, integrity: string, cross: CrossOrigin): string {
  const isStyle = /\.css($|[?#])/i.test(url.trim());
  const address = url.trim() || (kind === 'style' ? 'https://example.com/style.css' : 'https://example.com/script.js');
  const src = attr(address);
  const tail = `integrity="${attr(integrity)}"` + (cross === 'none' ? '' : ` crossorigin="${cross}"`);
  switch (kind) {
    case 'script':
      return `<script src="${src}" ${tail}></script>`;
    case 'module':
      return `<script type="module" src="${src}" ${tail}></script>`;
    case 'style':
      return `<link rel="stylesheet" href="${src}" ${tail}>`;
    case 'preload':
      return `<link rel="preload" href="${src}" as="${isStyle ? 'style' : 'script'}" ${tail}>`;
    case 'modulepreload':
      return `<link rel="modulepreload" href="${src}" ${tail}>`;
  }
}

/** True se l'indirizzo punta a un altro host: senza `crossorigin` il browser blocca la risorsa. */
export function isCrossOriginUrl(url: string): boolean {
  return /^\s*(https?:)?\/\//i.test(url);
}

export interface SriToken {
  algo: SriAlgo;
  /** Base64 normalizzato (alfabeto standard, senza `=` finali). */
  value: string;
}

const normalize = (b64: string): string => b64.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');

/** Impronte utilizzabili in un attributo o in un tag intero; il resto si ignora, come fanno i browser. */
export function parseIntegrity(input: string): SriToken[] {
  const found = /\bintegrity\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(input);
  if (!found && /</.test(input)) return [];
  const value = found ? (found[1] ?? found[2] ?? found[3]) : input.replace(/^\s*["']|["']\s*$/g, '');
  const out: SriToken[] = [];
  for (const part of value.split(/\s+/)) {
    const m = /^(sha256|sha384|sha512)-([A-Za-z0-9+/_-]+={0,2})(\?.*)?$/i.exec(part);
    if (m) out.push({ algo: m[1].toLowerCase() as SriAlgo, value: normalize(m[2]) });
  }
  return out;
}

export interface VerifyResult {
  ok: boolean;
  /** Algoritmo che il browser userebbe: il più forte fra quelli presenti. */
  algo: SriAlgo;
}

/** Come il browser: contano solo le impronte dell'algoritmo più forte, e ne basta una uguale. null: nessuna utilizzabile. */
export function verifyIntegrity(input: string, hashes: SriHashes): VerifyResult | null {
  const tokens = parseIntegrity(input);
  const algo = [...SRI_ALGOS].reverse().find((a) => tokens.some((t) => t.algo === a));
  if (!algo) return null;
  return { algo, ok: tokens.some((t) => t.algo === algo && t.value === normalize(hashes[algo])) };
}
