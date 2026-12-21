// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFRef, PDFStream } from 'pdf-lib';

/**
 * Pulizia prima del salvataggio dei PDF modificati sul posto. pdf-lib scrive tutti gli oggetti che ha letto, anche quelli
 * che nessuno usa più: un flusso XMP staccato dal catalogo, le vecchie voci di un indice, le Info di un salvataggio
 * incrementale precedente con l'autore di allora. Togliere un riferimento non basta, l'oggetto va eliminato.
 */

/** Elimina gli oggetti non raggiungibili dal trailer (Root, Info, Encrypt). Rende quanti ne ha eliminati. */
export function pruneUnreachable(doc: PDFDocument): number {
  const ctx = doc.context;
  const seen = new Set<string>();
  const stack: PDFObject[] = [];
  const t = ctx.trailerInfo;
  for (const o of [t.Root, t.Info, t.Encrypt]) if (o) stack.push(o);
  while (stack.length) {
    const o = stack.pop()!;
    if (o instanceof PDFRef) {
      if (seen.has(o.tag)) continue;
      seen.add(o.tag);
      const v = ctx.lookup(o);
      if (v) stack.push(v);
    } else if (o instanceof PDFDict) {
      for (const [, v] of o.entries()) stack.push(v);
    } else if (o instanceof PDFArray) {
      for (let i = 0; i < o.size(); i++) stack.push(o.get(i));
    } else if (o instanceof PDFStream) {
      stack.push(o.dict);
    }
  }
  let removed = 0;
  for (const [ref] of ctx.enumerateIndirectObjects()) {
    if (!seen.has(ref.tag)) {
      ctx.delete(ref);
      removed++;
    }
  }
  return removed;
}

/** Toglie la voce /Metadata (flussi XMP) da catalogo, pagine, immagini, font e da ogni altro dizionario. */
export function removeAllXmp(doc: PDFDocument): number {
  const key = PDFName.of('Metadata');
  let removed = 0;
  const strip = (d: PDFDict): void => {
    if (d.has(key)) {
      d.delete(key);
      removed++;
    }
  };
  strip(doc.catalog);
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (obj instanceof PDFDict) strip(obj);
    else if (obj instanceof PDFStream) strip(obj.dict);
  }
  return removed;
}
