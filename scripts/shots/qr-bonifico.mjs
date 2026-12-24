// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di qr-bonifico.
export default async function ({ shot, expectValue }) {
  await shot('qr-bonifico.png', {
    width: 1280,
    dark: false,
    path: '/qr-bonifico/',
    setup: async (page) => {
      await page.fill('#qbo-name', 'Associazione Il Faro');
      await page.fill('#qbo-iban', 'IT60X0542811101000000123457');
      await page.waitForSelector('[data-testid=qbo-error]');
      await page.fill('#qbo-iban', 'IT60X0542811101000000123456');
      await page.fill('#qbo-amount', '25');
      await page.fill('#qbo-text', 'Quota associativa 2026');
      await page.waitForSelector('[data-testid=qbo-qr]');
      await expectValue(
        page,
        '[data-testid=qbo-payload]',
        'BCD\n002\n1\nSCT\n\nAssociazione Il Faro\nIT60X0542811101000000123456\nEUR25\n\n\nQuota associativa 2026',
      );
      await page.waitForTimeout(200);
    },
  });
}
