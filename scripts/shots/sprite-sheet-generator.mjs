// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di sprite-sheet-generator: quattro quadrati 64×64, griglia a due colonne, CSS e ZIP.
export default async function ({ shot, expectValue, must }) {
  await shot('sprite-sheet-generator.png', {
    width: 1280,
    dark: false,
    path: '/sprite-sheet-generator/',
    setup: async (page) => {
      const images = await page.evaluate(() =>
        ['#d9485f', '#3b82c4', '#3f9a6b', '#d99a2b'].map((color, i) => {
          const c = document.createElement('canvas');
          c.width = 64;
          c.height = 64;
          const x = c.getContext('2d');
          x.fillStyle = color;
          x.beginPath();
          x.arc(32, 32, 30, 0, Math.PI * 2);
          x.fill();
          x.fillStyle = '#fff';
          x.font = 'bold 28px sans-serif';
          x.textAlign = 'center';
          x.textBaseline = 'middle';
          x.fillText(String(i + 1), 32, 34);
          return c.toDataURL('image/png').split(',')[1];
        }),
      );
      await page
        .locator('app-file-drop input[type=file]')
        .setInputFiles(images.map((b64, i) => ({ name: `icona-${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') })));
      // 2 × 2 celle da 64 con 2 px di spazio: 130 × 130
      await expectValue(page, '[data-testid=ssg-size]', 'Immagini: 4. Foglio di 130 × 130 pixel', 'misure compatte');
      await page.getByRole('button', { name: 'Griglia', exact: true }).click();
      await page.fill('#ssg-columns', '2');
      await page.locator('#ssg-columns').blur();
      await expectValue(page, '[data-testid=ssg-size]', 'Immagini: 4. Foglio di 130 × 130 pixel', 'griglia');
      const css = await page.getByTestId('ssg-css').textContent();
      must(css.includes('.sprite-icona-4 {\n  width: 64px;\n  height: 64px;\n  background-position: -66px -66px;\n}'), 'CSS: ' + css);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ssg-download').click()]);
      must(dl.suggestedFilename() === 'sprite.zip', 'nome: ' + dl.suggestedFilename());
      await expectValue(page, '[data-testid=ssg-status]', 'Scaricato sprite.zip.', 'stato');
      await page.waitForTimeout(300);
    },
  });
}
