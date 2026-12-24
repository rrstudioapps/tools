// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Parte che usa pdf.js e il canvas: solo nel browser. */
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PasswordProtectedError, openPdf } from '../pdf-tools/pdf-thumbs';
import { pageToLines, type RawItem } from '../pdf-to-text/pdf-to-text';
import { MAX_PAGES, MAX_PDF_BYTES, commonScale, type PageText } from './pdf-compare';

export type LoadError = 'type' | 'size' | 'pages' | 'password' | 'invalid';

export interface Source {
  name: string;
  doc: PDFDocumentProxy;
  texts: PageText[];
}

export const closeSource = (s: Source | null): void => void s?.doc.loadingTask.destroy();

/** Apre il file e ne legge il testo. `stale` interrompe la lettura se nel frattempo è stato scelto altro (rende null). */
export async function loadSource(file: File, stale: () => boolean): Promise<Source | { error: LoadError } | null> {
  if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return { error: 'type' };
  if (file.size > MAX_PDF_BYTES) return { error: 'size' };
  let doc: PDFDocumentProxy | null = null;
  try {
    doc = await openPdf(new Uint8Array(await file.arrayBuffer()));
    if (doc.numPages > MAX_PAGES) {
      void doc.loadingTask.destroy();
      return { error: 'pages' };
    }
    const texts: PageText[] = [];
    for (let n = 1; n <= doc.numPages && !stale(); n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const items: RawItem[] = [];
      for (const it of content.items) {
        if (!('str' in it)) continue;
        const t = it.transform as number[];
        items.push({ str: it.str, x: t[4], y: t[5], width: it.width, height: it.height || Math.abs(t[3]) || Math.hypot(t[0], t[1]) });
      }
      texts.push(pageToLines(items).lines.map((l) => l.plain));
      page.cleanup();
    }
    if (stale()) {
      void doc.loadingTask.destroy();
      return null;
    }
    return { name: file.name, doc, texts };
  } catch (e) {
    void doc?.loadingTask.destroy();
    return { error: e instanceof PasswordProtectedError ? 'password' : 'invalid' };
  }
}

/**
 * Disegna le due pagine (o una sola) su immagini della stessa dimensione, alla stessa scala, su fondo bianco.
 * La pagina mancante resta bianca.
 */
export async function renderPair(
  a: { doc: PDFDocumentProxy; index: number } | null,
  b: { doc: PDFDocumentProxy; index: number } | null,
  maxSide: number,
): Promise<{ a: ImageData; b: ImageData; resized: boolean }> {
  const pages = await Promise.all([a, b].map((s) => (s ? s.doc.getPage(s.index + 1) : null)));
  const sizes = pages.flatMap((p) => (p ? [p.getViewport({ scale: 1 })] : []));
  const scale = commonScale(sizes, maxSide);
  const width = Math.max(1, ...sizes.map((s) => Math.round(s.width * scale)));
  const height = Math.max(1, ...sizes.map((s) => Math.round(s.height * scale)));
  const [left, right] = await Promise.all(
    pages.map(async (page) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, width, height);
      if (page) {
        const viewport = page.getViewport({ scale });
        const own = document.createElement('canvas');
        own.width = Math.max(1, Math.round(viewport.width));
        own.height = Math.max(1, Math.round(viewport.height));
        await page.render({ canvas: own, viewport }).promise;
        ctx.drawImage(own, 0, 0);
        own.width = own.height = 0;
        page.cleanup();
      }
      const data = ctx.getImageData(0, 0, width, height);
      canvas.width = canvas.height = 0;
      return data;
    }),
  );
  // formati diversi: un margine bianco in più non si vede nei pixel
  const resized = sizes.length === 2 && (Math.abs(sizes[0].width - sizes[1].width) > 1 || Math.abs(sizes[0].height - sizes[1].height) > 1);
  return { a: left, b: right, resized };
}
