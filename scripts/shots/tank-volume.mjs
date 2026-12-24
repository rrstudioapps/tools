// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di tank-volume.
export default async function ({ shot, expectValue }) {
  await shot('tank-volume.png', {
    width: 1280,
    dark: false,
    path: '/tank-volume/',
    setup: async (page) => {
      // piscina 8 × 4, profondità da 1 a 2 m: 8 × 4 × 1,5 = 48 m³
      await page.selectOption('#tkv-shape', 'pool');
      await expectValue(page, '[data-testid=tkv-out-litres]', '48.000 l');
      // cilindro orizzontale Ø 1,2 × 2 m riempito a metà: π × 0,6² × 2 = 2261,9 l
      await page.selectOption('#tkv-shape', 'horizontal');
      await page.fill('#tkv-level', '0,6');
      await expectValue(page, '[data-testid=tkv-out-litres]', '2.261,9 l');
      await expectValue(page, '[data-testid=tkv-out-atLevel]', '1.131 l');
      await expectValue(page, '[data-testid=tkv-out-percent]', '50%');
      // 2261,9 l a 20 l/min = 113,1 min
      await expectValue(page, '[data-testid=tkv-out-fill]', '1 h 53 min');
    },
  });
}
