// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di braille-translator.
export default async function ({ shot, expectValue }) {
  await shot('braille-translator.png', {
    width: 1280,
    dark: false,
    path: '/braille-translator/',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Braille → testo', exact: true }).click();
      await page.fill('#brl-text', '⠨⠗⠕⠍⠁ ⠼⠁⠃');
      await expectValue(page, '[data-testid=brl-result]', 'Roma 12', 'lettura inversa');
      await page.getByRole('button', { name: 'Testo → braille', exact: true }).click();
      await page.fill('#brl-text', 'Ciao, sono le 18!');
      await expectValue(page, '[data-testid=brl-result]', '⠨⠉⠊⠁⠕⠂ ⠎⠕⠝⠕ ⠇⠑ ⠼⠁⠓⠖', 'testo in braille');
      await page.getByTestId('brl-empty-dots').check();
      await page.waitForSelector('[data-testid=brl-svg] path.void', { state: 'attached' });
      await page.waitForTimeout(200);
    },
  });
}
