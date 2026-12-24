// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di pdf-poster: una pagina PDF su 3×2 fogli, errore sulla griglia, scaricamento e controllo dei fogli.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export default async function ({ shot, expectValue }) {
  await shot('pdf-poster.png', {
    width: 1280,
    dark: false,
    path: '/pdf-poster/',
    setup: async (page) => {
      const d = await PDFDocument.create();
      const font = await d.embedFont(StandardFonts.HelveticaBold);
      const p = d.addPage([842, 595]);
      p.drawRectangle({ x: 30, y: 30, width: 782, height: 535, color: rgb(0.18, 0.43, 0.62) });
      p.drawText('FESTA IN PIAZZA', { x: 80, y: 320, size: 76, font, color: rgb(1, 1, 1) });
      p.drawCircle({ x: 421, y: 170, size: 80, color: rgb(0.95, 0.75, 0.2) });
      await page.locator('app-file-drop input[type=file]').setInputFiles([{ name: 'locandina.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }]);
      await page.getByTestId('ppo-preview').waitFor();
      await page.fill('#ppo-cols', '11');
      await page.getByTestId('ppo-plan-error').waitFor();
      await page.fill('#ppo-cols', '3');
      // A4 verticale: composizione 1559×1542 pt, orizzontale: 2299×1049 pt. La pagina 842×595 viene più grande in verticale.
      await expectValue(page, '[data-testid=ppo-summary]', 'Fogli da stampare: 6 (griglia 3 × 2). Poster di 55 × 38,9 cm, ingrandimento 185%.', 'riepilogo');
      const tiles = await page.getByTestId('ppo-tile').count();
      if (tiles !== 6) throw new Error('fogli nello schema: ' + tiles);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ppo-go').click()]);
      if (dl.suggestedFilename() !== 'locandina-poster.pdf') throw new Error('nome: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const out = await PDFDocument.load(Buffer.concat(chunks));
      if (out.getPageCount() !== 6) throw new Error('pagine: ' + out.getPageCount());
      await page.getByTestId('ppo-done').waitFor();
      await page.waitForTimeout(300);
    },
  });
}
