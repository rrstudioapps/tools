// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { toPdfText } from '../invoice-generator/invoice-generator-pdf';
import { fit, type Scene } from './weekly-timetable';

const A4 = [841.89, 595.28] as const;
const MARGIN = 24;

function color(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return rgb(r, g, b);
}

/** Una pagina A4 (orizzontale se l'orario è più largo che alto), ingrandito o ridotto per starci tutto. */
export async function buildTimetablePdf(scene: Scene, title: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(title);
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const allowed = new Set(regular.getCharacterSet());
  const [pw, ph] = scene.width >= scene.height ? A4 : [A4[1], A4[0]];
  const page = doc.addPage([pw, ph]);
  const k = Math.min((pw - 2 * MARGIN) / scene.width, (ph - 2 * MARGIN) / scene.height);
  const left = (pw - scene.width * k) / 2;
  const top = ph - MARGIN;
  for (const b of scene.boxes) {
    page.drawRectangle({ x: left + b.x * k, y: top - (b.y + b.h) * k, width: b.w * k, height: b.h * k, color: color(b.fill), borderColor: color('#888888'), borderWidth: 0.6 });
  }
  for (const l of scene.labels) {
    const font = l.bold ? bold : regular;
    const size = l.size * k;
    const text = fit(toPdfText(l.text.normalize('NFC'), allowed).replace(/\n/g, ' '), l.width * k, (s) => font.widthOfTextAtSize(s, size));
    page.drawText(text, { x: left + l.x * k, y: top - l.y * k, size, font, color: color('#111111') });
  }
  return doc.save();
}
