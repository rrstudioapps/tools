// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di bingo-card-generator.
export default async function ({ shot, expectValue }) {
  await shot('bingo-card-generator.png', {
    width: 1280,
    dark: false,
    path: '/bingo-card-generator/',
    setup: async (page) => {
      await expectValue(page, '[data-testid=bcg-summary]', 'Cartelle: 6. Fogli da stampare: 1.', 'una serie');
      await page.fill('#bcg-series', '99');
      await expectValue(page, '[data-testid=bcg-error]', 'Inserisci un numero intero da 1 a 20.', 'limite delle serie');
      await page.fill('#bcg-series', '2');
      await expectValue(page, '[data-testid=bcg-summary]', 'Cartelle: 12. Fogli da stampare: 2.', 'due serie');
      await page.getByRole('button', { name: 'Bingo di parole', exact: true }).click();
      await page.getByTestId('bcg-example').click();
      await expectValue(page, '[data-testid=bcg-words-count]', 'Voci: 30 (ne servono almeno 24).', 'voci dell\'esempio');
      await expectValue(page, '[data-testid=bcg-summary]', 'Cartelle: 12. Fogli da stampare: 3.', 'parole');
      await page.getByRole('button', { name: 'Tombola', exact: true }).click();
      await page.fill('#bcg-series', '1');
      await expectValue(page, '[data-testid=bcg-summary]', 'Cartelle: 6. Fogli da stampare: 1.', 'ritorno alla tombola');
    },
  });
}
