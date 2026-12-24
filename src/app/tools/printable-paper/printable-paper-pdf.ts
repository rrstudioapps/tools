// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, PDFName } from 'pdf-lib';
import { COLORS, PT_PER_MM, buildSheet, pdfContent, validate, type PaperOptions } from './printable-paper';

/** PDF vettoriale: tutte le pagine sono uguali e condividono lo stesso flusso di disegno. */
export async function buildPaperPdf(options: PaperOptions, title: string): Promise<Uint8Array> {
  if (validate(options).length) throw new Error('invalid options');
  const sheet = buildSheet(options);
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const content = doc.context.register(doc.context.flateStream(pdfContent(sheet, COLORS[options.color])));
  for (let i = 0; i < options.pages; i++) {
    const page = doc.addPage([sheet.width * PT_PER_MM, sheet.height * PT_PER_MM]);
    page.node.set(PDFName.of('Contents'), content);
  }
  return doc.save();
}
