// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di subnet-aggregator.
export default async function ({ shot, expectValue }) {
  await shot('subnet-aggregator.png', {
    width: 1280,
    dark: false,
    path: '/subnet-aggregator/',
    setup: async (page) => {
      await page.fill('#sag-include', '10.0.0.0/24\nboh');
      await page.waitForSelector('[data-testid=sag-error]');
      await page.fill('#sag-include', '192.168.0.0/24\n192.168.1.0/24\n192.168.1.128/25\n10.0.0.1 - 10.0.0.6\n2001:db8::/33\n2001:db8:8000::/33');
      await expectValue(page, '[data-testid=sag-out-6]', '2001:db8::/32');
      await expectValue(page, '[data-testid=sag-out-4]', '10.0.0.1/32\n10.0.0.2/31\n10.0.0.4/31\n10.0.0.6/32\n192.168.0.0/23');
      await page.fill('#sag-exclude', '192.168.0.0/24');
      await expectValue(page, '[data-testid=sag-out-4]', '10.0.0.1/32\n10.0.0.2/31\n10.0.0.4/31\n10.0.0.6/32\n192.168.1.0/24');
      await page.fill('#sag-query', '192.168.1.20');
      await expectValue(page, '[data-testid=sag-answer]', 'Sì, è tutto compreso nel risultato.');
    },
  });
}
