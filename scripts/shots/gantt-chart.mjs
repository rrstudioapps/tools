// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di gantt-chart.
export default async function ({ shot, expectValue }) {
  await shot('gantt-chart.png', {
    width: 1280,
    dark: false,
    path: '/gantt-chart/',
    setup: async (page) => {
      const cell = (row, col) => `[data-testid=gnt-table] tbody tr:nth-child(${row}) td:nth-child(${col})`;
      await page.getByTestId('gnt-example').click();
      // 2 marzo 2026 (lunedì) + 3 giorni; la seconda attività parte il giorno dopo
      await expectValue(page, cell(1, 5), '04/03/2026', 'fine della prima attività');
      await expectValue(page, cell(2, 5), '09/03/2026', 'fine della seconda');
      await expectValue(page, cell(5, 4), '22/03/2026', 'traguardo');
      await page.getByTestId('gnt-workdays').check();
      await expectValue(page, cell(2, 5), '11/03/2026', 'fine della seconda nei giorni lavorativi');
      await expectValue(page, cell(5, 4), '30/03/2026', 'traguardo nei giorni lavorativi');
      await page.getByTestId('gnt-chart').waitFor();
      await page.waitForTimeout(200);
    },
  });
}
