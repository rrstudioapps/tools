// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di uptime-calculator.
export default async function ({ shot, expectValue }) {
  await shot('uptime-calculator.png', {
    width: 1280,
    dark: false,
    path: '/uptime-calculator/',
    setup: async (page) => {
      await page.fill('#upt-percent', '150');
      await page.waitForSelector('[data-testid=upt-error]');
      await page.fill('#upt-percent', '99,9');
      await expectValue(page, '[data-testid=upt-availability]', '99,9%');
      await expectValue(page, '[data-testid=upt-day]', '1 min 26 s');
      await expectValue(page, '[data-testid=upt-month]', '43 min 50 s');
      await expectValue(page, '[data-testid=upt-year]', '8 h 45 min 58 s');
    },
  });
}
