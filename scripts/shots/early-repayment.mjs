// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di early-repayment.
export default async function ({ shot, expectValue }) {
  await shot('early-repayment.png', {
    width: 1280,
    dark: false,
    path: '/early-repayment/',
    setup: async (page) => {
      // tasso zero: 12 rate da 100, dopo 2 restano 1.000
      await page.fill('#erp-capital', '1200');
      await page.fill('#erp-tan', '0');
      await page.fill('#erp-months', '12');
      await page.fill('#erp-paid', '2');
      await expectValue(page, '[data-testid=erp-balance]', '1.000,00 €', 'residuo a tasso zero');
      await page.fill('#erp-capital', '100000');
      await page.fill('#erp-tan', '3');
      await page.fill('#erp-months', '240');
      await page.fill('#erp-paid', '60');
      await page.getByRole('button', { name: 'Ridurre la durata', exact: true }).click();
      await page.fill('#erp-amount', '100000');
      await page.waitForSelector('[data-testid=erp-error]');
      await page.fill('#erp-amount', '20000');
      await page.fill('#erp-penalty', '1');
      // rata invariata: 554,60 € (100.000 € al 3% in 240 mesi)
      await expectValue(page, '[data-testid=erp-after-payment]', '554,60 €', 'rata invariata');
      await page.waitForSelector('[data-testid=erp-plan]');
    },
  });
}
