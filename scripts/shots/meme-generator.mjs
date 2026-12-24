// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di meme-generator: foto disegnata al volo, scritte in alto e in basso, fascia bianca e file scaricato.
export default async function ({ shot, expectValue }) {
  await shot('meme-generator.png', {
    width: 1280,
    dark: false,
    path: '/meme-generator/',
    setup: async (page) => {
      const b64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 800;
        c.height = 600;
        const x = c.getContext('2d');
        x.fillStyle = '#7fb3d5';
        x.fillRect(0, 0, 800, 600);
        x.fillStyle = '#5b8c3e';
        x.fillRect(0, 420, 800, 180);
        x.fillStyle = '#f4d35e';
        x.beginPath();
        x.arc(400, 300, 120, 0, Math.PI * 2);
        x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'sole.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
      await page.waitForSelector('[data-testid=mem-stage]');
      await page.fill('[data-testid=mem-text-0]', 'Quando è venerdì');
      await page.fill('[data-testid=mem-text-1]', 'e il server regge');
      await page.fill('#mem-bar', 'Fine settimana');
      // con la fascia il canvas diventa più alto della foto
      await page.waitForFunction(() => document.querySelector('[data-testid=mem-preview]')?.height > 600);
      // l'ultima scritta modificata è quella in basso, ancorata al 98%
      await expectValue(page, '#mem-y', '98', 'posizione del testo in basso');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mem-download').click()]);
      if (dl.suggestedFilename() !== 'sole-meme.jpg') throw new Error('nome: ' + dl.suggestedFilename());
      // fascia: corpo 8% di 600 = 48 px, una riga (48·1,2) più il margine (48) = 106 px
      await expectValue(page, '[data-testid=mem-status]', 'Scaricata sole-meme.jpg (800×706 px).', 'stato');
    },
  });
}
