// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di steganography: nasconde un testo, lo rilegge dal PNG scaricato e lascia il risultato in vista.
import { readFileSync } from 'node:fs';

export default async function ({ shot, expectValue }) {
  await shot('steganography.png', {
    width: 1280,
    dark: false,
    path: '/steganography/',
    setup: async (page) => {
      const dataUrl = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 320;
        canvas.height = 180;
        const context = canvas.getContext('2d');
        const gradient = context.createLinearGradient(0, 0, 320, 180);
        gradient.addColorStop(0, '#1d4e89');
        gradient.addColorStop(1, '#f2b134');
        context.fillStyle = gradient;
        context.fillRect(0, 0, 320, 180);
        return canvas.toDataURL('image/png');
      });
      const cover = { name: 'tramonto.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') };
      const secret = 'Appuntamento domani alle 18 in piazza.';
      const input = 'app-file-drop input[type=file]';
      await page.setInputFiles(input, [cover]);
      await expectValue(page, '[data-testid=stg-image]', 'tramonto.png: 320 × 180 pixel', 'immagine');
      await page.fill('#stg-text', secret);
      await page.fill('#stg-password', 'correct horse');
      await page.getByTestId('stg-run').click();
      await page.waitForSelector('[data-testid=stg-done]', { timeout: 30000 });
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('stg-download').click()]);
      const hidden = { name: 'tramonto-copia.png', mimeType: 'image/png', buffer: readFileSync(await download.path()) };
      await page.getByRole('button', { name: 'Leggi un testo', exact: true }).click();
      await page.setInputFiles(input, [hidden]);
      await expectValue(page, '[data-testid=stg-image]', 'tramonto-copia.png: 320 × 180 pixel', 'immagine con testo');
      await page.fill('#stg-password', 'correct horse');
      await page.getByTestId('stg-run').click();
      await expectValue(page, '[data-testid=stg-found]', secret, 'testo trovato', 30000);
    },
  });
}
