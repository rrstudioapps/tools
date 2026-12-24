// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di app-icon-generator: un logo quadrato, controllo delle anteprime e dello ZIP scaricato.
export default async function ({ shot, expectValue }) {
  await shot('app-icon-generator.png', {
    width: 1280,
    dark: false,
    path: '/app-icon-generator/',
    setup: async (page) => {
      const b64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 1024;
        const x = c.getContext('2d');
        x.fillStyle = '#2e6e9e';
        x.fillRect(112, 112, 800, 800);
        x.fillStyle = '#fff';
        x.beginPath();
        x.arc(512, 512, 250, 0, Math.PI * 2);
        x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
      await page.fill('#aig-background', '#f4ead2');
      // nell'anteprima adattiva l'angolo è lo sfondo scelto
      await page.waitForFunction(() => {
        const c = document.querySelector('[data-testid=aig-android-preview]');
        return c && c.width === 192 && [...c.getContext('2d').getImageData(2, 2, 1, 1).data].join() === '244,234,210,255';
      });
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('aig-download').click()]);
      if (dl.suggestedFilename() !== 'icone-app.zip') throw new Error('nome: ' + dl.suggestedFilename());
      // iOS 14, Android 19, PWA 6, Windows 7
      await expectValue(page, '[data-testid=aig-status]', 'ZIP pronto con 46 file.', 'stato');
    },
  });
}
