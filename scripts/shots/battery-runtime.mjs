// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di battery-runtime.
export default async function ({ shot, expectValue }) {
  await shot('battery-runtime.png', {
    width: 1280,
    dark: false,
    path: '/battery-runtime/',
    setup: async (page) => {
      await expectValue(page, '[data-testid=bat-runtime]', '6 h 17 min', 'durata');
      await expectValue(page, '[data-testid=bat-wh]', '37 Wh', 'energia');
      await page.getByRole('button', { name: 'Ricariche', exact: true }).click();
      await expectValue(page, '[data-testid=bat-charges]', '1,7', 'ricariche');
      await page.fill('#bat-amount', '30000');
      await expectValue(page, '[data-testid=bat-wh]', '111 Wh', 'energia');
      const flight = await page.getByTestId('bat-flight').innerText();
      if (!/approvazione/.test(flight)) throw new Error('classe aereo inattesa: ' + flight);
      await expectValue(page, '[data-testid=bat-charges]', '5', 'ricariche con 30000 mAh');
      await page.waitForTimeout(200);
    },
  });
}
