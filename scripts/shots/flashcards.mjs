// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di flashcards.
export default async function ({ shot, expectValue }) {
  await shot('flashcards.png', {
    width: 1280,
    dark: false,
    path: '/flashcards/',
    setup: async (page) => {
      await page.getByTestId('fcd-example').click();
      await expectValue(page, '[data-testid=fcd-count]', '6 carte nel mazzo', 'conteggio delle carte');
      await page.getByLabel('Mescola le carte').uncheck();
      await page.getByTestId('fcd-written').check();
      await page.getByTestId('fcd-start').click();
      await expectValue(page, '[data-testid=fcd-question]', 'cane', 'prima carta');
      await page.fill('#fcd-given', 'dog');
      await page.getByTestId('fcd-check').click();
      await expectValue(page, '[data-testid=fcd-verdict]', 'Risposta corretta.', 'esito');
      await page.getByTestId('fcd-right').click();
      await expectValue(page, '[data-testid=fcd-question]', 'gatto', 'seconda carta');
      await page.fill('#fcd-given', 'cat');
      await page.getByTestId('fcd-check').click();
      await expectValue(page, '[data-testid=fcd-verdict]', 'Risposta corretta.', 'esito');
    },
  });
}
