// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('percentile-zscore.png', {
    width: 1280,
    dark: false,
    path: '/percentile-zscore/',
    setup: async (page) => {
      await page.fill('#pzs-x', '130');
      await expectValue(page, '[data-testid=pzs-r-z]', '2', 'punteggio z');
      await expectValue(page, '[data-testid=pzs-r-percentile]', '97,725', 'percentile');
      await page.getByRole('button', { name: 'Valore critico', exact: true }).click();
      await expectValue(page, '[data-testid="pzs-r-critical.two"]', '1,959964', 'valore critico');
      await page.getByRole('button', { name: 'Tra due valori', exact: true }).click();
      await expectValue(page, '[data-testid=pzs-r-between]', '0,6826895 (68,2689%)', 'probabilità tra i due');
    },
  });
}
