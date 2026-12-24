// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di org-chart.
export default async function ({ shot, expectValue }) {
  await shot('org-chart.png', {
    width: 1280,
    dark: false,
    path: '/org-chart/',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Tabella', exact: true }).click();
      await page.fill('#ogc-text', 'a;;b\nb;;a');
      await page.waitForSelector('[data-testid=ogc-warnings]');
      await page.getByRole('button', { name: 'Testo rientrato', exact: true }).click();
      await page.getByTestId('ogc-example').click();
      // sette righe nell'esempio
      await expectValue(page, '[data-testid=ogc-count]', 'Persone: 7', 'conteggio');
      await page.waitForFunction(() => document.querySelector('[data-testid=ogc-preview]')?.naturalWidth > 0);
    },
  });
}
