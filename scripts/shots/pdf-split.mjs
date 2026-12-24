// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di pdf-split: divide per pagine vuote e per segnalibri (niente segnalibri = errore) e controlla lo ZIP.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { unzipSync } from 'fflate';

export default async function ({ shot, expectValue }) {
  await shot('pdf-split.png', {
    width: 1280,
    dark: false,
    path: '/pdf-split/',
    setup: async (page) => {
      // 6 pagine: la terza è vuota e separa due documenti (2 + 3 pagine)
      const d = await PDFDocument.create();
      const font = await d.embedFont(StandardFonts.HelveticaBold);
      for (let i = 1; i <= 6; i++) {
        const p = d.addPage([595, 842]);
        if (i === 3) continue;
        p.drawRectangle({ x: 60, y: 620, width: 475, height: 120, color: rgb(0.18, 0.43, 0.62) });
        p.drawText(`Pagina ${i}`, { x: 60, y: 560, size: 40, font });
      }
      await page.setInputFiles('app-file-drop input[type=file]', [{ name: 'scansione.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await d.save()) }]);
      await page.waitForSelector('[data-testid=pdf-info]');
      await page.getByTestId('psb-run').click();
      await page.waitForSelector('[data-testid=psb-error]');
      await page.getByRole('button', { name: 'Pagine vuote', exact: true }).click();
      await page.getByTestId('psb-run').click();
      await expectValue(page, '[data-testid=psb-count]', '2 parti', 'parti per pagine vuote');
      const rows = (await page.getByTestId('psb-part').allInnerTexts()).join(' | ');
      if (!/scansione-parte-01\.pdf[\s\S]*pagine 1-2[\s\S]*scansione-parte-02\.pdf[\s\S]*pagine 4-6/.test(rows)) throw new Error('parti inattese: ' + rows);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('psb-zip').click()]);
      if (dl.suggestedFilename() !== 'scansione-diviso.zip') throw new Error('nome dello ZIP: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const files = unzipSync(new Uint8Array(Buffer.concat(chunks)));
      const counts = await Promise.all(Object.values(files).map(async (b) => (await PDFDocument.load(b)).getPageCount()));
      if (counts.join() !== '2,3') throw new Error('pagine nello ZIP: ' + counts.join());
      await page.waitForTimeout(200);
    },
  });
}
