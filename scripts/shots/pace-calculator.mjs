// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di pace-calculator.
export default async function ({ shot, expectValue }) {
  await shot('pace-calculator.png', {
    width: 1280,
    dark: false,
    path: '/pace-calculator/',
    setup: async (page) => {
      // 10 km in 50:00: 5:00/km, 12 km/h
      await expectValue(page, '[data-testid=pcc-out-pace-km]', '5:00', 'ritmo per km');
      await expectValue(page, '[data-testid=pcc-out-pace-mi]', '8:03', 'ritmo per miglio');
      await expectValue(page, '[data-testid=pcc-out-kmh]', '12', 'velocità km/h');
      await expectValue(page, '[data-testid=pcc-out-mph]', '7,46', 'velocità mph');
      // maratona a 5:30/km: tempo 3:52:04
      await page.selectOption('#pcc-mode', 'distance-pace');
      await page.selectOption('#pcc-preset', 'marathon');
      await expectValue(page, '[data-testid=pcc-out-time]', '3:52:04', 'tempo maratona');
      // ritmo a zero: errore
      await page.fill('#pcc-pace', '0:00');
      await page.waitForSelector('[data-testid=pcc-error]');
      await page.fill('#pcc-pace', '5:30');
      // di nuovo 10 km in 50:00
      await page.selectOption('#pcc-mode', 'distance-time');
      await page.selectOption('#pcc-preset', '10k');
      await expectValue(page, '[data-testid=pcc-out-pace-km]', '5:00', 'ritmo dopo il ritorno');
      await expectValue(page, '[data-testid=pcc-split-10] td:last-child', '0:50:00', 'tempo al decimo km');
      await expectValue(page, '[data-testid=pcc-est-21097500] td:nth-child(2)', '1:50:19', 'stima mezza maratona');
      await page.waitForTimeout(200);
    },
  });
}
