// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di break-even-calculator.
export default async function ({ shot, expectValue }) {
  await shot('break-even-calculator.png', {
    width: 1280,
    dark: false,
    path: '/break-even-calculator/',
    setup: async (page) => {
      await page.fill('#bev-fixed', '10000');
      await page.fill('#bev-price', '10');
      await page.fill('#bev-variable', '12');
      await page.waitForSelector('[data-testid=bev-error]');
      await page.fill('#bev-price', '25');
      await page.fill('#bev-variable', '15');
      await expectValue(page, '[data-testid=bev-units]', '1.000', 'unità di pareggio');
      await expectValue(page, '[data-testid=bev-revenue]', '25.000,00 €', 'fatturato di pareggio');
      await expectValue(page, '[data-testid=bev-margin]', '10,00 € (40%)', 'margine');
      await page.fill('#bev-target', '5000');
      await page.fill('#bev-expected', '1250');
      await expectValue(page, '[data-testid=bev-target-units]', '1.500', 'unità per l\'utile');
      await expectValue(page, '[data-testid=bev-profit]', '2.500,00 €', 'utile previsto');
      await page.waitForSelector('[data-testid=bev-chart]');
    },
  });
}
