// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di paper-sizes: A4, misure personalizzate non valide, peso di un plico.
export default async function ({ shot, expectValue }) {
  await shot('paper-sizes.png', {
    width: 1280,
    dark: false,
    path: '/paper-sizes/',
    setup: async (page) => {
      await expectValue(page, '[data-testid=psz-mm]', '210 × 297 mm');
      await expectValue(page, '[data-testid=psz-px]', '2.480 × 3.508 pixel a 300 dpi');
      await page.selectOption('#psz-size', 'custom');
      await page.fill('#psz-w', '0');
      await page.waitForSelector('[data-testid=psz-error]');
      await page.selectOption('#psz-size', 'a4');
      await page.fill('#psz-sheets', '20');
      await page.fill('#psz-extra', '25');
      await expectValue(page, '[data-testid=psz-one]', '4,99 g');
      await expectValue(page, '[data-testid=psz-pack]', '99,79 g');
      await expectValue(page, '[data-testid=psz-total]', '124,79 g');
    },
  });
}
