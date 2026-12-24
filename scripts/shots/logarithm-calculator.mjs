// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('logarithm-calculator.png', {
    width: 1280,
    dark: false,
    path: '/logarithm-calculator/',
    setup: async (page) => {
      await expectValue(page, '[data-testid=lgc-r-result]', '3', 'log10 di 1000');
      await page.getByRole('button', { name: 'pH', exact: true }).click();
      await expectValue(page, '[data-testid=lgc-r-ph]', '3', 'pH di 0,001 mol/L');
      await page.getByRole('button', { name: 'Proprietà', exact: true }).click();
      await page.fill('#lgc-m', '100');
      await page.fill('#lgc-n', '1000');
      await expectValue(page, '[data-testid=lgc-r-result]', '5', 'logaritmo del prodotto');
    },
  });
}
