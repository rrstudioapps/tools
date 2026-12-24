// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di led-resistor.
export default async function ({ shot, expectValue }) {
  await shot('led-resistor.png', {
    width: 1280,
    dark: false,
    path: '/led-resistor/',
    setup: async (page) => {
      await page.fill('#ldr-series', '3');
      await expectValue(page, '[data-testid=ldr-value]', '300 Ω', 'resistenza E24');
      await expectValue(page, '[data-testid=ldr-e12]', '330 Ω', 'resistenza E12');
      await expectValue(page, '[data-testid=ldr-power]', '120 mW', 'potenza');
      await page.fill('#ldr-series', '6');
      await page.waitForSelector('[data-testid=ldr-error]');
      await page.fill('#ldr-series', '3');
      await page.fill('#ldr-parallel', '4');
      await expectValue(page, '[data-testid=ldr-total]', '80 mA · 960 mW', 'totale');
      await page.waitForSelector('[data-testid=ldr-schema]');
      await page.waitForTimeout(200);
    },
  });
}
