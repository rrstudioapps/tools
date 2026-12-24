// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di chart-maker.
export default async function ({ shot, expectValue }) {
  await shot('chart-maker.png', {
    width: 1280,
    dark: false,
    path: '/chart-maker/',
    setup: async (page) => {
      await page.getByTestId('chm-example').click();
      await page.waitForSelector('[data-testid=chm-preview]');
      await expectValue(page, '[data-testid=chm-table] tbody tr:first-child td:nth-child(2)', '1.200', 'primo valore');
      await page.selectOption('#chm-type', 'pie');
      await page.waitForSelector('#chm-series');
      await page.fill('#chm-text', 'a;-1');
      await page.waitForSelector('[data-testid=chm-error]');
      await page.getByTestId('chm-example').click();
      await page.selectOption('#chm-type', 'bar');
      // l'anteprima deve essere un'immagine che il browser riesce a leggere
      await page.waitForFunction(() => document.querySelector('[data-testid=chm-preview]')?.naturalWidth === 800);
    },
  });
}
