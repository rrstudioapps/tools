// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('clothing-ring-sizes.png', {
    width: 1280,
    dark: false,
    path: '/clothing-ring-sizes/',
    setup: async (page) => {
      // misura italiana 14 = 54 mm di circonferenza
      await page.selectOption('#crs-ring-system', 'it');
      await page.fill('#crs-ring-value', '14');
      await expectValue(page, '[data-testid=crs-out-circumference]', '54 mm');
      await expectValue(page, '[data-testid=crs-out-diameter]', '17,2 mm');
      await expectValue(page, '[data-testid=crs-out-us]', '6,75');
      await expectValue(page, '[data-testid=crs-out-uk]', 'N');
      await page.getByRole('button', { name: 'Vestiti', exact: true }).click();
      await page.fill('#crs-chest', '88');
      await page.fill('#crs-waist', '70');
      await page.fill('#crs-hips', '96');
      await expectValue(page, '[data-testid=crs-out-it]', '42');
      await expectValue(page, '[data-testid=crs-out-letter]', 'M');
    },
  });
}
