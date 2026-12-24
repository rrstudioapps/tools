// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di sudoku-generator.
export default async function ({ shot, expectValue }) {
  await shot('sudoku-generator.png', {
    width: 1280,
    dark: false,
    path: '/sudoku-generator/',
    setup: async (page) => {
      // risolutore con lo schema di esempio di Wikipedia
      await page.getByRole('button', { name: 'Risolvi', exact: true }).first().click();
      await page.fill('#sdk-paste', '53..7....6..195....98....6.8...6...34..8.3..17...2...6.6....28....419..5....8..79');
      await page.getByTestId('sdk-load').click();
      await expectValue(page, '#sdk-c0', '5');
      await page.getByTestId('sdk-solve').click();
      await expectValue(page, '#sdk-c2', '4');
      await expectValue(page, '[data-testid=sdk-note]', 'Risolto: la soluzione è unica.');
      // schema generato da un seme fisso
      await page.getByRole('button', { name: 'Genera e gioca', exact: true }).click();
      await page.fill('#sdk-seed', 'rrstudio');
      await page.getByTestId('sdk-create').click();
      await page.waitForSelector('[data-testid=sdk-info]');
      await page.getByTestId('sdk-check').click();
      await expectValue(page, '[data-testid=sdk-note]', 'Finora nessun errore.');
      await page.getByTestId('sdk-hint').click();
      await page.waitForFunction(`/^Riga \\d, colonna \\d: \\d\\.$/.test(document.querySelector('[data-testid=sdk-note]')?.textContent.trim() ?? '')`, null, { timeout: 5000 });
    },
  });
}
