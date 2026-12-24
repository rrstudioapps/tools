// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di loan-comparison.
export default async function ({ shot, expectValue }) {
  await shot('loan-comparison.png', {
    width: 1280,
    dark: false,
    path: '/loan-comparison/',
    setup: async (page) => {
      await page.fill('#lnc-a-amount', '10000');
      await page.fill('#lnc-a-tan', '6');
      await page.fill('#lnc-a-months', '60');
      await page.fill('#lnc-b-amount', '10000');
      await page.fill('#lnc-b-tan', '0');
      await page.fill('#lnc-b-months', '60');
      await page.fill('#lnc-b-upfront', '900');
      // A: rata 193,33, interessi 1.599,67 (calcolati dal piano); B: rata 10.000/60 e solo i 900 di costi
      await expectValue(page, '[data-testid=lnc-payment-A]', '193,33 €', 'rata A');
      await expectValue(page, '[data-testid=lnc-payment-B]', '166,67 €', 'rata B');
      await expectValue(page, '[data-testid=lnc-cost-B]', '900,00 €', 'costo B');
      await expectValue(page, '[data-testid=lnc-cheapest]', 'Costo totale più basso: prestito B.', 'il meno caro');
      await page.waitForSelector('[data-testid=lnc-timeline]');
    },
  });
}
