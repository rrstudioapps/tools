// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { unzlibSync } from 'fflate';

/** Solo per i test: byte come stringa latin1. */
export const latin = (b: Uint8Array): string => Array.from(b, (c) => String.fromCharCode(c)).join('');

/** Solo per i test: testo del file più i flussi Flate decompressi (gli oggetti compressi finiscono in object stream). */
export function pdfAllText(bytes: Uint8Array): string {
  const raw = latin(bytes);
  let out = raw;
  const re = /stream\r?\n/g;
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    const start = m.index + m[0].length;
    const end = raw.indexOf('endstream', start);
    if (end < 0) break;
    try {
      out += latin(unzlibSync(bytes.subarray(start, end)));
    } catch {
      /* non compresso o non Flate */
    }
  }
  return out;
}
