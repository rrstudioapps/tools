// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools

/**
 * Lettura di codici da pixel RGBA con zxing-wasm (zxing-cpp in WebAssembly, caricata solo quando serve):
 * QR, Data Matrix, Aztec, PDF417, MaxiCode e codici a barre lineari (EAN, UPC, Code 128, Code 39, ITF…).
 * Il file .wasm è servito dal sito (`/zxing/`, copiato da angular.json): mai dalla CDN predefinita della libreria.
 */

type Reader = typeof import('zxing-wasm/reader');

export interface ScanResult {
  text: string;
  /** Formato letto, come lo chiama zxing (es. `QRCode`, `DataMatrix`, `EAN13`). */
  format: string;
  /** Nome leggibile del formato (es. `QR Code`, `Data Matrix`, `EAN-13`). */
  formatLabel: string;
  /** Angoli del codice nell'immagine analizzata (coordinate dell'immagine ridotta). */
  corners: { x: number; y: number }[];
}

/** Percorso del .wasm rispetto alla pagina (stesso dominio). */
export const WASM_PATH = 'zxing/zxing_reader.wasm';

let lib: Promise<Reader> | null = null;
/** Sostituisce il .wasm caricato dal sito (solo per i test, che girano fuori dal browser). */
let wasmBinary: ArrayBuffer | null = null;

export function useWasmBinary(bin: ArrayBuffer): void {
  wasmBinary = bin;
  lib = null;
}

export function loadReader(): Promise<Reader> {
  lib ??= import('zxing-wasm/reader').then((m) => {
    const overrides = wasmBinary
      ? { wasmBinary }
      : { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? new URL(WASM_PATH, document.baseURI).href : prefix + path) };
    m.prepareZXingModule({ overrides, fireImmediately: true });
    return m;
  });
  return lib;
}

/** Decodifica un'immagine RGBA, provando anche i colori invertiti e le rotazioni. Restituisce il primo codice valido. */
export async function decodePixels(data: Uint8ClampedArray, width: number, height: number): Promise<ScanResult | null> {
  if (width < 8 || height < 8 || data.length < width * height * 4) return null;
  const m = await loadReader();
  const image = { data, width, height, colorSpace: 'srgb' } as ImageData;
  const results = await m.readBarcodes(image, { maxNumberOfSymbols: 1 });
  const r = results.find((x) => x.isValid && x.text !== '');
  if (!r) return null;
  const p = r.position;
  return {
    text: r.text,
    format: r.format,
    formatLabel: m.formatToLabel(r.format as Parameters<Reader['formatToLabel']>[0]) || r.format,
    corners: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft],
  };
}

/** Dimensioni ridotte in modo che il lato più lungo non superi `max` (mai ingrandisce). */
export function fitSize(width: number, height: number, max: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
