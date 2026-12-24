// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di cross-stitch-pattern: immagine a tre fasce generata nel browser, 30 × 20 punti e tre colori.
export default async function ({ shot, expectValue }) {
  await shot('cross-stitch-pattern.png', {
    width: 1280,
    dark: false,
    path: '/cross-stitch-pattern/',
    setup: async (page) => {
      const dataUrl = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 300;
        c.height = 200;
        const x = c.getContext('2d');
        ['#1f6f50', '#f4f1e8', '#c0392b'].forEach((color, i) => {
          x.fillStyle = color;
          x.fillRect(i * 100, 0, 100, 200);
        });
        return c.toDataURL('image/png');
      });
      await page.fill('#xst-width', '30');
      await page.fill('#xst-colors', '3');
      await page.setInputFiles('app-file-drop input[type=file]', { name: 'bandiera.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') });
      await expectValue(page, '[data-testid=xst-grid]', '30 × 20 punti, 600 da ricamare, 3 colori.', 'griglia');
      await expectValue(page, '[data-testid=xst-size]', 'Misura finita: 5,4 × 3,6 cm su tela da 14 punti per pollice.', 'misura');
      const rows = await page.locator('[data-testid=xst-legend] tbody tr').count();
      if (rows !== 3) throw new Error('righe della legenda: ' + rows);
    },
  });
}
