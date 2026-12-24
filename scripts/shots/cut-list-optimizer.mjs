// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di cut-list-optimizer: quattro quarti di pannello senza lama ne riempiono uno, con la lama ne servono quattro.
export default async function ({ shot, expectValue }) {
  await shot('cut-list-optimizer.png', {
    width: 1280,
    dark: false,
    path: '/cut-list-optimizer/',
    setup: async (page) => {
      await page.fill('#cto-pieces', '500x500 4 Quarto');
      await page.fill('#cto-stock', '1000x1000');
      await page.getByTestId('cto-go').click();
      await expectValue(page, '[data-testid=cto-summary]', '1 pannello, 4 pezzi, sfrido 0% (lama compresa).', 'senza lama');
      await page.fill('#cto-pieces', '600x400 4 Fianco\n800x300 3 Ripiano !\n400x300 4 Cassetto');
      await page.fill('#cto-stock', '2000x1200');
      await page.fill('#cto-kerf', '3');
      await page.getByTestId('cto-go').click();
      await page.waitForSelector('[data-testid=cto-summary]');
      const summary = (await page.getByTestId('cto-summary').innerText()).trim();
      if (!summary.includes('11 pezzi')) throw new Error('pezzi mancanti: ' + summary);
      if (await page.getByTestId('cto-unplaced').count()) throw new Error('ci sono pezzi non piazzati');
    },
  });
}
