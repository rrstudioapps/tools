// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di electricity-cost.
export default async function ({ shot, expectValue }) {
  await shot('electricity-cost.png', {
    width: 1280,
    dark: false,
    path: '/electricity-cost/',
    setup: async (page) => {
      await page.fill('#elc-price', '0,25');
      await page.fill('#elc-name-0', 'Televisore');
      await page.fill('#elc-watts-0', '100');
      await page.fill('#elc-hours-0', '10');
      // 1 kWh al giorno, 365 all'anno
      await expectValue(page, '[data-testid=elc-cost-year]', '91,25 €', 'spesa annua');
      await expectValue(page, '[data-testid=elc-cost-month]', '7,60 €', 'spesa mensile');
      await expectValue(page, '[data-testid=elc-kwh-year]', '365 kWh', 'consumo annuo');
      await page.fill('#elc-hours-0', '30');
      await page.waitForSelector('[data-testid=elc-error-0]');
      await page.fill('#elc-hours-0', '10');
      await page.getByTestId('elc-add').click();
      await page.fill('#elc-name-1', 'Modem');
      await page.fill('#elc-watts-1', '10');
      await page.fill('#elc-hours-1', '24');
      // il modem aggiunge 87,6 kWh all'anno ai 365 del televisore
      await expectValue(page, '[data-testid=elc-kwh-year]', '452,6 kWh', 'consumo con due apparecchi');
      await expectValue(page, '[data-testid=elc-cost-year]', '113,15 €', 'spesa con due apparecchi');
      await page.waitForTimeout(200);
    },
  });
}
