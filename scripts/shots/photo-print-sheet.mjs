// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di photo-print-sheet: foto generata, 8 fototessere sul 10×15, errore di numero e JPEG a 300 dpi.
export default async function ({ shot, expectValue }) {
  await shot('photo-print-sheet.png', {
    width: 1280,
    dark: false,
    path: '/photo-print-sheet/',
    setup: async (page) => {
      // ritratto schematico disegnato nel browser, grande abbastanza da restare sopra i 200 dpi
      const data = await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 700;
        c.height = 900;
        const x = c.getContext('2d');
        x.fillStyle = '#dfe6ec';
        x.fillRect(0, 0, 700, 900);
        x.fillStyle = '#35566f';
        x.beginPath();
        x.ellipse(350, 900, 300, 300, 0, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = '#c9a183';
        x.beginPath();
        x.ellipse(350, 380, 170, 220, 0, 0, Math.PI * 2);
        x.fill();
        return c.toDataURL('image/png').split(',')[1];
      });
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'ritratto.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
      await expectValue(page, '[data-testid=pps-summary]', 'Foto sul foglio: 8 di 8 possibili (4 colonne × 2 righe, foglio orizzontale).', 'disposizione 35×45 su 10×15');
      await page.fill('#pps-count', '9');
      await page.waitForSelector('[data-testid=pps-error]');
      await page.fill('#pps-count', '');
      await page.getByTestId('pps-preview').waitFor();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pps-jpg').click()]);
      if (dl.suggestedFilename() !== 'foglio-foto-10x15.jpg') throw new Error('nome: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const jpg = Buffer.concat(chunks);
      if (jpg[13] !== 1 || jpg.readUInt16BE(14) !== 300 || jpg.readUInt16BE(16) !== 300) throw new Error('densità JPEG non a 300 dpi');
      await page.waitForTimeout(300);
    },
  });
}
