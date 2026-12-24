// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di image-dither: sfumatura 800×500, misure, tavolozza Game Boy, riduzione 4 e file scaricato.
export default async function ({ shot, expectValue }) {
  await shot('image-dither.png', {
    width: 1280,
    dark: false,
    path: '/image-dither/',
    setup: async (page) => {
      const b64 = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 800;
        c.height = 500;
        const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, 800, 500);
        g.addColorStop(0, '#000');
        g.addColorStop(1, '#fff');
        x.fillStyle = g;
        x.fillRect(0, 0, 800, 500);
        x.fillStyle = '#c33';
        x.beginPath();
        x.arc(400, 250, 150, 0, Math.PI * 2);
        x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'sfondo.png', mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') });
      await expectValue(page, '[data-testid=idt-size]', 'Elaborata a 400 × 250 pixel, file di 800 × 500 pixel', 'misure');
      await page.getByRole('button', { name: 'Game Boy', exact: true }).click();
      await page.fill('#idt-pixel', '4');
      await expectValue(page, '[data-testid=idt-size]', 'Elaborata a 200 × 125 pixel, file di 800 × 500 pixel', 'riduzione');
      await page.waitForFunction(() => [...document.querySelectorAll('ul.swatches li')].map((li) => li.textContent.trim()).join() === '#0f380f,#306230,#8bac0f,#9bbc0f');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('idt-download').click()]);
      if (dl.suggestedFilename() !== 'sfondo-dithering.png') throw new Error('nome: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const png = Buffer.concat(chunks);
      if (png.readUInt32BE(16) !== 800 || png.readUInt32BE(20) !== 500) throw new Error('misure del PNG');
      await expectValue(page, '[data-testid=idt-status]', 'Scaricato sfondo-dithering.png.', 'stato');
      await page.waitForTimeout(300);
    },
  });
}
