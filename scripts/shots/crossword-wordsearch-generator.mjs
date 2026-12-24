// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di crossword-wordsearch-generator.
export default async function ({ shot, expectValue }) {
  await shot('crossword-wordsearch-generator.png', {
    width: 1280,
    dark: false,
    path: '/crossword-wordsearch-generator/',
    setup: async (page) => {
      await page.getByTestId('cws-example').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=cws-list] li').length === 8);
      // cruciverba: tutte le 8 parole dell'esempio, con le definizioni orizzontali e verticali
      await page.getByRole('button', { name: 'Cruciverba', exact: true }).click();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=cws-across] li, [data-testid=cws-down] li').length >= 6);
      await page.fill('#cws-words', 'sole\nsole');
      await expectValue(page, '[data-testid=cws-issues] li', 'Riga 2: parola già presente.', 'doppione');
      await page.getByTestId('cws-example').click();
      await page.getByRole('button', { name: 'Crucipuzzle', exact: true }).click();
      await page.getByTestId('cws-show-solution').check();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=cws-list] li').length === 8 && document.querySelector('svg .mark'));
    },
  });
}
