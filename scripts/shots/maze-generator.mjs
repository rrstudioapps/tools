// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export default async function ({ shot, expectValue, must }) {
  await shot('maze-generator.png', {
    width: 1280,
    dark: false,
    path: '/maze-generator/',
    setup: async (page) => {
      await page.fill('#mzg-cols', '100');
      await page.waitForSelector('[data-testid=mzg-error]');
      must((await page.getByTestId('mzg-sheet').count()) === 0, 'con un valore fuori intervallo non si disegna');
      await page.fill('#mzg-cols', '12');
      await page.fill('#mzg-rows', '14');
      await page.fill('#mzg-seed', '42');
      await page.fill('#mzg-sheets', '2');
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=mzg-sheet]').length === 2);
      await expectValue(page, '[data-testid=mzg-sheet]:nth-child(2) figcaption', 'Labirinto con seme 43', 'seme del secondo foglio');
      await page.getByRole('button', { name: 'Circolare', exact: true }).click();
      await page.waitForSelector('#mzg-rings');
      await page.fill('#mzg-rings', '9');
      await page.check('[data-testid=mzg-solution]');
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=mzg-path]').length === 2);
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('mzg-png').click()]);
      must(download.suggestedFilename() === 'labirinti.zip', 'nome dello ZIP inatteso');
      await page.waitForTimeout(150);
    },
  });
}
