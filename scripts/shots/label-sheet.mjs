// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di label-sheet.
export default async function ({ shot, expectValue, must }) {
  await shot('label-sheet.png', {
    width: 1280,
    dark: false,
    path: '/label-sheet/',
    setup: async (page) => {
      await page.fill('#lbs-list', 'Ada Rossi | Via Roma 1 | 10121 Torino\nBruno Verdi | Corso Italia 22 | 20122 Milano\nCarla Neri | Via Po 5 | 00198 Roma');
      await expectValue(page, '[data-testid=lbs-summary]', 'Etichette: 3. Fogli: 1.');
      // Code 128: le barre arrivano da jsbarcode, caricata al momento
      await page.selectOption('#lbs-code', 'code128');
      await page.waitForFunction(() => document.querySelector('[data-testid=lbs-preview] g.label path')?.getAttribute('d'));
      await page.selectOption('#lbs-code', 'qr');
      await page.fill('#lbs-skip', '2');
      await page.locator('#lbs-skip').blur();
      await page.waitForTimeout(200);
      const labels = await page.locator('[data-testid=lbs-preview] g.label').count();
      must(labels === 3, `etichette nell'anteprima: ${labels}`);
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('lbs-download').click()]);
      must(download.suggestedFilename() === 'etichette.pdf', 'nome del PDF: ' + download.suggestedFilename());
    },
  });
}
