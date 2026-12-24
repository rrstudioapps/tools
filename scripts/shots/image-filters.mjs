// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di image-filters: un'immagine, bianco e nero, controllo dei pixel dell'anteprima e del file scaricato.
export default async function ({ shot, expectValue }) {
  await shot('image-filters.png', {
    width: 1280,
    dark: false,
    path: '/image-filters/',
    setup: async (page) => {
      const b64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 640;
        c.height = 420;
        const x = c.getContext('2d');
        ['#c0504d', '#e0a030', '#5b8c3e', '#2e6e9e'].forEach((color, i) => {
          x.fillStyle = color;
          x.fillRect(i * 160, 0, 160, 420);
        });
        x.fillStyle = '#fff';
        x.beginPath();
        x.arc(320, 210, 110, 0, Math.PI * 2);
        x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'colori.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
      await page.waitForFunction(() => document.querySelector('[data-testid=ifl-after]')?.width === 640);
      await page.fill('#ifl-grayscale', '100');
      await page.fill('#ifl-vignette', '60');
      await expectValue(page, '[data-testid=ifl-value-grayscale]', '100', 'valore del bianco e nero');
      // il pixel in alto al centro dell'anteprima deve diventare grigio
      await page.waitForFunction(() => {
        const p = document.querySelector('[data-testid=ifl-after]').getContext('2d').getImageData(200, 200, 1, 1).data;
        return p[0] === p[1] && p[1] === p[2];
      });
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ifl-download').click()]);
      if (dl.suggestedFilename() !== 'colori-filtri.png') throw new Error('nome: ' + dl.suggestedFilename());
      await expectValue(page, '[data-testid=ifl-status]', 'Scaricato colori-filtri.png.', 'stato');
      await page.waitForTimeout(300);
    },
  });
}
