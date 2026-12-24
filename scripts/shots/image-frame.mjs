// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di image-frame: immagine 800×500, misure del risultato, file scaricato e sfumatura pronta.
export default async function ({ shot, expectValue }) {
  await shot('image-frame.png', {
    width: 1280,
    dark: false,
    path: '/image-frame/',
    setup: async (page) => {
      const b64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 800;
        c.height = 500;
        const x = c.getContext('2d');
        x.fillStyle = '#f4f4f2';
        x.fillRect(0, 0, 800, 500);
        x.fillStyle = '#222';
        x.fillRect(0, 0, 800, 56);
        x.fillStyle = '#bbb';
        for (let i = 0; i < 7; i++) x.fillRect(40, 100 + i * 52, 720 - (i % 3) * 140, 22);
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'schermata.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
      // lato corto 500: margine 8% = 40 px per lato (l'ombra, 20+8 px, ci sta)
      await expectValue(page, '[data-testid=ifr-size]', '880 × 580 pixel', 'misure');
      await page.getByRole('button', { name: 'Oceano', exact: true }).click();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ifr-download').click()]);
      if (dl.suggestedFilename() !== 'schermata-cornice.png') throw new Error('nome: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const png = Buffer.concat(chunks);
      if (png.readUInt32BE(16) !== 880 || png.readUInt32BE(20) !== 580) throw new Error('misure del PNG');
      await expectValue(page, '[data-testid=ifr-status]', 'Scaricato schermata-cornice.png.', 'stato');
      await page.waitForTimeout(300);
    },
  });
}
