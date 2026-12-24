// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di raid-calculator.
export default async function ({ shot, expectValue }) {
  await shot('raid-calculator.png', {
    width: 1280,
    dark: false,
    path: '/raid-calculator/',
    setup: async (page) => {
      await expectValue(page, '[data-testid=rdc-usable]', '12 TB');
      await page.fill('#rdc-count-0', '2');
      await page.waitForSelector('[data-testid=rdc-error]');
      await page.fill('#rdc-count-0', '8');
      await page.selectOption('#rdc-level', 'raid60');
      await expectValue(page, '[data-testid=rdc-usable]', '16 TB');
      await expectValue(page, '[data-testid=rdc-efficiency]', '50%');
      await expectValue(page, '[data-testid=rdc-safe]', '2');
      await expectValue(page, '[data-testid=rdc-max]', '4');
      await page.fill('#rdc-spares', '1');
      await expectValue(page, '[data-testid=rdc-efficiency]', '44,4%');
    },
  });
}
