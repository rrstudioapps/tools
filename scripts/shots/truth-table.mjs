// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di truth-table.
export default async function ({ shot, expectValue }) {
  await shot('truth-table.png', {
    width: 1280,
    dark: false,
    path: '/truth-table/',
    setup: async (page) => {
      await page.fill('#tru-expr', 'A and');
      await page.waitForSelector('[data-testid=tru-error]');
      await page.fill('#tru-expr', '(A and B) or (A and not B) or C');
      await expectValue(page, '[data-testid=tru-min\\.sop]', 'A ∨ C', 'forma minima');
      // A o C: 6 righe vere su 8
      await expectValue(page, '[data-testid=tru-summary]', 'Soddisfacibile. Righe vere: 6 su 8.', 'riepilogo');
      await page.fill('#tru-other', 'A');
      await expectValue(page, '[data-testid=tru-eq]', 'Non sono equivalenti. Righe diverse: 2 su 8.', 'non equivalenti');
      await page.fill('#tru-other', 'A or C');
      await expectValue(page, '[data-testid=tru-eq]', 'Le due espressioni sono equivalenti.', 'equivalenti');
      await page.getByTestId('tru-steps').check();
      await page.waitForTimeout(200);
    },
  });
}
