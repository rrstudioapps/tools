// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di math-worksheets.
export default async function ({ shot, expectValue }) {
  await shot('math-worksheets.png', {
    width: 1280,
    dark: false,
    path: '/math-worksheets/',
    setup: async (page) => {
      await page.getByTestId('mws-op-sub').check();
      await page.fill('#mws-count', '24');
      await expectValue(page, '[data-testid=mws-total]', '24 esercizi nella scheda.', 'numero di esercizi');
      const items = await page.locator('[data-testid=mws-answers] li').count();
      if (items !== 24) throw new Error('soluzioni attese 24, trovate ' + items);
    },
  });
}
