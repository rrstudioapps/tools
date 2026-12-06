// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { Base64Error, base64ToBytes, bytesToBase64 } from '../../shared/base64';

/** Peso massimo dell'immagine da codificare (5 MB). */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Lunghezza massima del testo Base64 / data URL accettato in ingresso (poco più di 5 MB decodificati). */
export const MAX_TEXT_CHARS = Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 1024;

/** Tipi di immagine riconosciuti dai primi byte. */
export type ImageMime = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp' | 'image/bmp' | 'image/x-icon' | 'image/avif' | 'image/svg+xml';

const EXT: Record<ImageMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/bmp': 'bmp',
  'image/x-icon': 'ico',
  'image/avif': 'avif',
  'image/svg+xml': 'svg',
};

/** Estensione del file per un tipo MIME (anche non riconosciuto: 'bin'). */
export function extensionFor(mime: string): string {
  return (EXT as Record<string, string>)[mime] ?? 'bin';
}

function startsWith(b: Uint8Array, sig: number[], offset = 0): boolean {
  return b.length >= offset + sig.length && sig.every((v, i) => b[offset + i] === v);
}

function ascii(b: Uint8Array, from: number, len: number): string {
  let s = '';
  for (let i = from; i < Math.min(b.length, from + len); i++) s += String.fromCharCode(b[i]);
  return s;
}

/** Riconosce il formato dai magic bytes (non dall'estensione); null se non è un'immagine nota. */
export function detectImageMime(b: Uint8Array): ImageMime | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (startsWith(b, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 4) === 'WEBP') return 'image/webp';
  if (ascii(b, 0, 2) === 'BM' && b.length >= 26) return 'image/bmp';
  if (startsWith(b, [0x00, 0x00, 0x01, 0x00]) && b.length >= 6 && b[4] > 0) return 'image/x-icon';
  if (ascii(b, 4, 4) === 'ftyp' && ['avif', 'avis'].includes(ascii(b, 8, 4))) return 'image/avif';
  // SVG: testo XML con elemento <svg (si guardano solo i primi 1024 caratteri)
  const head = new TextDecoder('utf-8').decode(b.subarray(0, 1024)).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return 'image/svg+xml';
  return null;
}

/** Dimensioni in pixel lette dall'intestazione, dove è semplice (PNG, GIF, BMP, JPEG); null altrimenti. */
export function readDimensions(b: Uint8Array, mime: ImageMime): { width: number; height: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (mime === 'image/png' && b.length >= 24) return { width: dv.getUint32(16), height: dv.getUint32(20) };
  if (mime === 'image/gif' && b.length >= 10) return { width: dv.getUint16(6, true), height: dv.getUint16(8, true) };
  if (mime === 'image/bmp' && b.length >= 26) return { width: dv.getInt32(18, true), height: Math.abs(dv.getInt32(22, true)) };
  if (mime === 'image/jpeg') {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { width: dv.getUint16(i + 7), height: dv.getUint16(i + 5) };
      }
      i += 2 + dv.getUint16(i + 2);
    }
  }
  return null;
}

/** Dimensione del Base64 per n byte (con padding). */
export function base64Length(n: number): number {
  return Math.ceil(n / 3) * 4;
}

/** Aumento percentuale del peso dovuto al Base64 (circa 33), arrotondato a un decimale; 0 se vuoto. */
export function overheadPercent(original: number, encoded: number): number {
  if (original <= 0) return 0;
  return Math.round(((encoded - original) / original) * 1000) / 10;
}

/** Peso leggibile (B, KB, MB) con base 1024. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function toDataUrl(mime: string, base64: string): string {
  return `data:${mime};base64,${base64}`;
}

export interface Snippets {
  html: string;
  css: string;
  markdown: string;
}

/** Snippet pronti da incollare. Il data URL contiene solo caratteri sicuri (Base64), quindi basta racchiuderlo tra virgolette. */
export function buildSnippets(dataUrl: string, alt = 'image'): Snippets {
  const safeAlt = alt.replace(/[<>"&\r\n\[\]]/g, ' ').replace(/\s+/g, ' ').trim() || 'image';
  return {
    html: `<img src="${dataUrl}" alt="${safeAlt}">`,
    css: `background-image: url("${dataUrl}");`,
    markdown: `![${safeAlt}](${dataUrl})`,
  };
}

export type DecodeErrorCode = 'empty' | 'tooLong' | 'chars' | 'length' | 'dataurl' | 'notImage' | 'tooBig';

export class ImageDecodeError extends Error {
  constructor(readonly code: DecodeErrorCode) {
    super(code);
  }
}

export interface DecodedImage {
  bytes: Uint8Array;
  /** Tipo riconosciuto dai byte. */
  mime: ImageMime;
  /** Tipo dichiarato nel data URL, se diverso da quello riconosciuto. */
  declaredMime: string | null;
}

/**
 * Decodifica un data URL (data:image/png;base64,...) o un Base64 puro. Il tipo si riconosce dai byte;
 * se il data URL ne dichiara un altro, viene restituito in `declaredMime`. Lancia ImageDecodeError.
 */
export function decodeImageText(text: string): DecodedImage {
  const trimmed = text.trim();
  if (trimmed === '') throw new ImageDecodeError('empty');
  if (trimmed.length > MAX_TEXT_CHARS) throw new ImageDecodeError('tooLong');
  let payload = trimmed;
  let declared: string | null = null;
  if (/^data:/i.test(trimmed)) {
    const m = /^data:([^;,]*)((?:;[^;,]*)*?),([\s\S]*)$/i.exec(trimmed);
    if (!m || !/;base64$/i.test(m[2])) throw new ImageDecodeError('dataurl');
    declared = m[1].toLowerCase() || null;
    payload = m[3];
  }
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(payload);
  } catch (e) {
    if (e instanceof Base64Error && e.code !== 'dataurl') throw new ImageDecodeError(e.code);
    throw new ImageDecodeError('chars');
  }
  if (bytes.length > MAX_IMAGE_BYTES) throw new ImageDecodeError('tooBig');
  const mime = detectImageMime(bytes);
  if (!mime) throw new ImageDecodeError('notImage');
  return { bytes, mime, declaredMime: declared && declared !== mime ? declared : null };
}

/** Codifica un'immagine già letta: tipo dai byte, Base64 e data URL. Lancia ImageDecodeError se non è un'immagine nota o è troppo grande. */
export function encodeImage(bytes: Uint8Array): { mime: ImageMime; base64: string; dataUrl: string } {
  if (bytes.length === 0) throw new ImageDecodeError('empty');
  if (bytes.length > MAX_IMAGE_BYTES) throw new ImageDecodeError('tooBig');
  const mime = detectImageMime(bytes);
  if (!mime) throw new ImageDecodeError('notImage');
  const base64 = bytesToBase64(bytes);
  return { mime, base64, dataUrl: toDataUrl(mime, base64) };
}
