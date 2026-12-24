// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di tournament-bracket.
export default async function ({ shot, expectValue }) {
  await shot('tournament-bracket.png', {
    width: 1280,
    dark: false,
    path: '/tournament-bracket/',
    setup: async (page) => {
      await page.fill('#tbr-names', 'Aquile\nLupi\nOrsi\nVolpi');
      // eliminazione diretta: semifinali 1-4 e 2-3
      await page.getByRole('button', { name: 'Eliminazione diretta', exact: true }).click();
      await page.getByTestId('tbr-create').click();
      await page.getByTestId('tbr-k0-0-0').click();
      await page.getByTestId('tbr-k0-1-0').click();
      await page.getByTestId('tbr-k1-0-0').click();
      await expectValue(page, '[data-testid=tbr-champion]', 'Vince il torneo: Aquile');
      // girone: vince chi gioca in casa la prima partita
      await page.getByRole('button', { name: 'Girone all\'italiana', exact: true }).click();
      await page.getByTestId('tbr-create').click();
      await page.fill('[data-testid=tbr-g0-0-0]', '3');
      await page.fill('[data-testid=tbr-g0-0-1]', '1');
      await page.fill('[data-testid=tbr-g0-1-0]', '2');
      await page.fill('[data-testid=tbr-g0-1-1]', '2');
      await expectValue(page, '[data-testid=tbr-table] tbody tr:first-child td:nth-child(3)', '3');
    },
  });
}
