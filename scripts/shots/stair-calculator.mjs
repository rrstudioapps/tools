// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di stair-calculator.
export default async function ({ shot, expectValue }) {
  await shot('stair-calculator.png', {
    width: 1280,
    dark: false,
    path: '/stair-calculator/',
    setup: async (page) => {
      // 272 cm con alzata 17: 16 alzate, pedata 63 − 34 = 29, sviluppo 15 × 29
      await page.fill('#stc-height', '272');
      await expectValue(page, '[data-testid=stc-out-risers]', '16');
      await expectValue(page, '[data-testid=stc-out-tread]', '29 cm');
      await expectValue(page, '[data-testid=stc-out-run]', '435 cm');
      // soluzione alternativa con 17 alzate: 16 cm esatti, pedata 31
      await page.getByTestId('stc-use-17').click();
      await expectValue(page, '#stc-risers', '17');
      await expectValue(page, '[data-testid=stc-out-rise]', '16 cm');
      await expectValue(page, '[data-testid=stc-out-tread]', '31 cm');
    },
  });
}
