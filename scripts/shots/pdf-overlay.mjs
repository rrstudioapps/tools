// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di pdf-overlay: carta intestata sotto un documento di due pagine, anteprima, errore di pagina e scaricamento.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export default async function ({ shot }) {
  await shot('pdf-overlay.png', {
    width: 1280,
    dark: false,
    path: '/pdf-overlay/',
    setup: async (page) => {
      const make = async (draw, pages) => {
        const d = await PDFDocument.create();
        const font = await d.embedFont(StandardFonts.HelveticaBold);
        for (let i = 1; i <= pages; i++) draw(d.addPage([595, 842]), font, i);
        return Buffer.from(await d.save());
      };
      const doc = await make((p, font, i) => {
        p.drawText(`Lettera, pagina ${i}`, { x: 60, y: 660, size: 24, font });
        for (let k = 0; k < 14; k++) p.drawRectangle({ x: 60, y: 610 - k * 30, width: k % 4 === 3 ? 260 : 475, height: 9, color: rgb(0.75, 0.75, 0.75) });
      }, 2);
      const letterhead = await make((p, font) => {
        p.drawRectangle({ x: 0, y: 740, width: 595, height: 102, color: rgb(0.18, 0.43, 0.62) });
        p.drawText('STUDIO ESEMPIO', { x: 60, y: 778, size: 28, font, color: rgb(1, 1, 1) });
        p.drawRectangle({ x: 60, y: 60, width: 475, height: 2, color: rgb(0.18, 0.43, 0.62) });
      }, 1);
      const inputs = page.locator('app-file-drop input[type=file]');
      await inputs.nth(0).setInputFiles([{ name: 'lettera.pdf', mimeType: 'application/pdf', buffer: doc }]);
      await inputs.nth(1).setInputFiles([{ name: 'intestata.pdf', mimeType: 'application/pdf', buffer: letterhead }]);
      await page.getByTestId('pov-thumb').waitFor();
      await page.fill('#pov-page', '2');
      await page.waitForSelector('[data-testid=pov-preview-error]');
      await page.fill('#pov-page', '1');
      await page.getByTestId('pov-thumb').waitFor();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pov-go').click()]);
      if (dl.suggestedFilename() !== 'lettera-con-sfondo.pdf') throw new Error('nome: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const out = await PDFDocument.load(Buffer.concat(chunks));
      if (out.getPageCount() !== 2) throw new Error('pagine: ' + out.getPageCount());
      await page.waitForSelector('[data-testid=pov-done]');
      await page.waitForTimeout(300);
    },
  });
}
