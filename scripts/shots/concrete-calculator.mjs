// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di concrete-calculator.
export default async function ({ shot, expectValue }) {
  await shot('concrete-calculator.png', {
    width: 1280,
    dark: false,
    path: '/concrete-calculator/',
    setup: async (page) => {
      // cilindro Ø 30 cm × 3 m: π × 0,15² × 3 = 0,212 m³
      await page.selectOption('#cnc-shape', 'cylinder');
      await expectValue(page, '[data-testid=cnc-out-net]', '0,212 m³');
      // soletta 4×3×10 cm: 1,2 m³, con il 10% 1,32 m³, sacchi da 12 litri → 110
      await page.selectOption('#cnc-shape', 'slab');
      await page.fill('#cnc-bagYield', '12');
      await page.fill('#cnc-bagKg', '25');
      await expectValue(page, '[data-testid=cnc-out-net]', '1,2 m³');
      await expectValue(page, '[data-testid=cnc-out-total]', '1,32 m³');
      await expectValue(page, '[data-testid=cnc-out-bags]', '110');
      await expectValue(page, '[data-testid=cnc-out-bagsKg]', '2.750 kg');
    },
  });
}
