// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di color-blindness-simulator.
export default async function ({ shot, expectValue }) {
  await shot('color-blindness-simulator.png', {
    width: 1280,
    dark: false,
    path: '/color-blindness-simulator/',
    setup: async (page) => {
      const pairs = async () => (await page.getByTestId('cbs-pairs').innerText()).replace(/\s+/g, ' ');
      // immagine: un quadrato rosso diventa giallo oliva con la deuteranopia
      await page.getByRole('button', { name: 'Immagine', exact: true }).click();
      const data = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 8;
        const x = c.getContext('2d');
        x.fillStyle = '#ff0000';
        x.fillRect(0, 0, 8, 8);
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.setInputFiles('app-file-drop input[type=file]', { name: 'rosso.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
      await expectValue(page, '[data-testid=cbs-size]', 'Immagine elaborata: 8 × 8 pixel (il lato lungo è limitato a 2000).', 'misure');
      await page.waitForFunction(() => {
        const c = document.querySelector('[data-testid=cbs-simulated]');
        return c && c.width === 8 && [...c.getContext('2d').getImageData(0, 0, 1, 1).data].join() === '147,147,0,255';
      });
      // palette
      await page.getByRole('button', { name: 'Palette', exact: true }).click();
      await page.fill('#cbs-colors', '#d62728 pippo');
      await expectValue(page, '[data-testid=cbs-error]', 'Non riconosciuti: pippo.', 'errore');
      await page.fill('#cbs-colors', '#d62728\n#2ca02c\n#1f77b4\n#ff7f0e\n#9467bd');
      await page.waitForSelector('[data-testid=cbs-pairs]');
      const text = await pairs();
      if (!text.includes('Deuteranopia: #d62728 e #2ca02c (distanza da 33,8 a 3,9)')) throw new Error('coppie: ' + text);
      await page.waitForTimeout(200);
    },
  });
}
