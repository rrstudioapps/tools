// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di tone-generator.
export default async function ({ shot, expectValue }) {
  await shot('tone-generator.png', {
    width: 1280,
    dark: false,
    path: '/tone-generator/',
    setup: async (page) => {
      await expectValue(page, '[data-testid=tng-note]', 'Nota più vicina: La4 (0 cent)', 'nota di partenza');
      await page.fill('#tng-freq', '30000');
      await page.waitForSelector('[data-testid=tng-error]');
      await page.fill('#tng-freq', '261,63');
      await expectValue(page, '[data-testid=tng-note]', 'Nota più vicina: Do4 (0 cent)', 'Do centrale');
      await page.getByTestId('tng-toggle').click();
      await expectValue(page, '[data-testid=tng-toggle]', 'Ferma', 'in ascolto');
      await page.getByTestId('tng-toggle').click();
      await expectValue(page, '[data-testid=tng-toggle]', 'Ascolta', 'fermato');
      await page.fill('#tng-length', '2');
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('tng-download').click()]);
      if (download.suggestedFilename() !== 'tono-261.63hz.wav') throw new Error('nome del file: ' + download.suggestedFilename());
      const chunks = [];
      for await (const c of await download.createReadStream()) chunks.push(c);
      const size = Buffer.concat(chunks).length;
      // intestazione di 44 byte + 2 s di campioni mono a 16 bit a 44100 Hz
      if (size !== 44 + 2 * 44100 * 2) throw new Error('dimensione del WAV: ' + size);
      await page.waitForTimeout(200);
    },
  });
}
