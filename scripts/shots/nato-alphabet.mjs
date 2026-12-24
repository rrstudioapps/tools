// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di nato-alphabet.
export default async function ({ shot, expectValue }) {
  await shot('nato-alphabet.png', {
    width: 1280,
    dark: false,
    path: '/nato-alphabet/',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Parole → testo', exact: true }).click();
      await page.fill('#nat-text', 'Alpha Bravo / Pippo');
      await expectValue(page, '[data-testid=nat-result]', 'AB ?', 'decodifica');
      await expectValue(page, '[data-testid=nat-unknown]', 'Parole non riconosciute (segnate con «?»): Pippo', 'parole ignote');
      await page.getByRole('button', { name: 'Testo → parole', exact: true }).click();
      await page.selectOption('#nat-alphabet', 'it');
      await page.fill('#nat-text', 'Bari 4');
      await expectValue(page, '[data-testid=nat-result]', 'Bari Ancona Roma Imola / Quattro', 'italiano');
      await page.selectOption('#nat-alphabet', 'nato');
      await page.fill('#nat-text', 'Rossi 42');
      await expectValue(page, '[data-testid=nat-result]', 'Romeo Oscar Sierra Sierra India / Four Two', 'NATO');
      await page.waitForTimeout(200);
    },
  });
}
