// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di combinatorics-calculator.
export default async function ({ shot, expectValue }) {
  await shot('combinatorics-calculator.png', {
    width: 1280,
    dark: false,
    path: '/combinatorics-calculator/',
    setup: async (page) => {
      const value = (id, expected) => expectValue(page, `[data-testid=cmb-${id}-value]`, expected, id);
      await page.getByRole('button', { name: 'Compleanni', exact: true }).click();
      await value('shared', '50,7297%');
      await value('half', '23');
      await page.getByRole('button', { name: 'Anagrammi', exact: true }).click();
      await value('anagrams', '34.650');
      await page.getByRole('button', { name: 'Conteggi', exact: true }).click();
      await page.fill('#cmb-n', 'x');
      await page.waitForSelector('[data-testid=cmb-error]');
      await page.fill('#cmb-n', '90');
      await page.fill('#cmb-k', '6');
      await value('combinations', '622.614.630');
    },
  });
}
