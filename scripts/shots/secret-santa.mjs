// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di secret-santa: con una sola strada possibile il risultato è deterministico.
export default async function ({ shot, expectValue }) {
  await shot('secret-santa.png', {
    width: 1280,
    dark: false,
    path: '/secret-santa/',
    setup: async (page) => {
      await page.fill('#sst-names', 'Anna\nBruno\nCarla');
      await page.fill('#sst-rules', 'Anna > Carla\nBruno > Anna\nCarla > Bruno');
      await page.getByTestId('sst-go').click();
      await expectValue(page, '[data-testid=sst-summary]', 'Sorteggio fatto per 3 persone. Gli abbinamenti restano nascosti.', 'sorteggio');
      await page.getByTestId('sst-open-0').click();
      await expectValue(page, '[data-testid=sst-to]', 'Fai il regalo a: Bruno', 'biglietto di Anna');
    },
  });
}
