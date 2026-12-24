// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di image-compare: due immagini 400×300 che differiscono per un rettangolo 100×60 (5%).
export default async function ({ shot, expectValue }) {
  await shot('image-compare.png', {
    width: 1280,
    dark: false,
    path: '/image-compare/',
    setup: async (page) => {
      const make = (changed) =>
        page.evaluate(async (changed) => {
          const cv = document.createElement('canvas');
          cv.width = 400;
          cv.height = 300;
          const x = cv.getContext('2d');
          x.fillStyle = '#457b9d';
          x.fillRect(0, 0, 400, 300);
          x.fillStyle = '#f1faee';
          x.fillRect(40, 40, 120, 120);
          if (changed) {
            x.fillStyle = '#e63946';
            x.fillRect(240, 180, 100, 60);
          }
          return cv.toDataURL('image/png').split(',')[1];
        }, changed);
      const inputs = page.locator('input[type=file]');
      await inputs.nth(0).setInputFiles({ name: 'prima.png', mimeType: 'image/png', buffer: Buffer.from(await make(false), 'base64') });
      await inputs.nth(1).setInputFiles({ name: 'dopo.png', mimeType: 'image/png', buffer: Buffer.from(await make(true), 'base64') });
      await expectValue(page, '[data-testid=imc-result]', 'Pixel diversi: 5% (6000 su 120000).', 'percentuale');
      await expectValue(page, '[data-testid=imc-box]', 'Le differenze stanno nel rettangolo 100×60 px che parte da (240, 180).', 'area');
      await page.getByRole('button', { name: 'Differenze', exact: true }).click();
      await page.waitForFunction(() => {
        const c = document.querySelector('[data-testid=imc-canvas-diff]');
        if (!c || c.width !== 400) return false;
        const d = c.getContext('2d').getImageData(290, 210, 1, 1).data;
        return d[0] === 255 && d[1] === 0 && d[2] === 200;
      });
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('imc-download').click()]);
      if (dl.suggestedFilename() !== 'differenze.png') throw new Error('nome file inatteso: ' + dl.suggestedFilename());
      await expectValue(page, '[data-testid=imc-status]', 'Scaricato differenze.png.', 'stato');
    },
  });
}
