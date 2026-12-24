// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di duotone-image: foto a bande, preset seppia, controllo dei pixel e del file scaricato.
export default async function ({ shot, expectValue }) {
  await shot('duotone-image.png', {
    width: 1280,
    dark: false,
    path: '/duotone-image/',
    setup: async (page) => {
      const b64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 640;
        c.height = 420;
        const x = c.getContext('2d');
        ['#000000', '#555555', '#aaaaaa', '#ffffff'].forEach((color, i) => {
          x.fillStyle = color;
          x.fillRect(i * 160, 0, 160, 420);
        });
        x.fillStyle = '#c0504d';
        x.beginPath();
        x.arc(320, 210, 110, 0, Math.PI * 2);
        x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'bande.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
      await page.getByTestId('dtn-preset-sepia').click();
      // le bande nera e bianca diventano i due colori del preset seppia (#2a1a0e e #f5e6cc)
      await page.waitForFunction(() => {
        const c = document.querySelector('[data-testid=dtn-preview]');
        if (!c || c.width !== 640) return false;
        const px = (x) => [...c.getContext('2d').getImageData(x, 20, 1, 1).data].slice(0, 3).join();
        return px(20) === '42,26,14' && px(620) === '245,230,204';
      });
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('dtn-download').click()]);
      if (dl.suggestedFilename() !== 'bande-bicromia.jpg') throw new Error('nome: ' + dl.suggestedFilename());
      await expectValue(page, '[data-testid=dtn-status]', 'Scaricata bande-bicromia.jpg.', 'stato');
    },
  });
}
