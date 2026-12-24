// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di pivot-table.
export default async function ({ shot, expectValue }) {
  await shot('pivot-table.png', {
    width: 1280,
    dark: false,
    path: '/pivot-table/',
    setup: async (page) => {
      await page.getByTestId('pvt-example').click();
      // somma dei sette importi dell'esempio
      await expectValue(page, '[data-testid=pvt-grand]', '9.600,5', 'totale generale');
      await page.selectOption('#pvt-agg', 'count');
      await expectValue(page, '[data-testid=pvt-grand]', '7', 'conteggio');
      await page.selectOption('#pvt-percent', 'total');
      await expectValue(page, '[data-testid=pvt-grand]', '100%', 'percentuale');
      await page.selectOption('#pvt-percent', 'none');
      await page.selectOption('#pvt-agg', 'sum');
      await page.selectOption('#pvt-sort', 'value-desc');
      await expectValue(page, '[data-testid=pvt-table] tbody tr:first-child th', 'Nord', 'ordinamento');
    },
  });
}
