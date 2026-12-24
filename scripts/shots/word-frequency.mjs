// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di word-frequency.
export default async function ({ shot, expectValue }) {
  await shot('word-frequency.png', {
    width: 1280,
    dark: false,
    path: '/word-frequency/',
    setup: async (page) => {
      await page.getByTestId('wfq-example').click();
      await expectValue(page, '[data-testid=wfq-total]', '26', 'parole nel testo');
      await expectValue(page, '[data-testid=wfq-distinct]', '17', 'parole diverse');
      await expectValue(page, '[data-testid=wfq-hapax]', '11', 'hapax');
      await expectValue(page, '[data-testid=wfq-table] tbody tr:first-child td:nth-of-type(1)', '3', 'volte di «carta»');
      await page.getByRole('button', { name: 'Terne', exact: true }).click();
      await expectValue(page, '[data-testid=wfq-table] tbody tr:first-child td:nth-of-type(1)', '2', 'terna più frequente');
      await page.getByRole('button', { name: 'Parole', exact: true }).click();
      await expectValue(page, '[data-testid=wfq-table] tbody tr:first-child td:nth-of-type(1)', '3', 'ritorno alle parole');
    },
  });
}
