// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('bit-flags.png', {
    width: 1280,
    dark: false,
    path: '/bit-flags/',
    setup: async (page) => {
      await page.fill('#bfl-value', '0b10101');
      await expectValue(page, '[data-testid=bfl-dec]', '21', 'decimale');
      await expectValue(page, '[data-testid=bfl-hex]', '0x00000015', 'esadecimale');
      // LEVEL : 3 parte dal bit 3 (dopo EXECUTE): 21 = READ + EXECUTE + LEVEL 2
      await expectValue(page, '#bfl-field-LEVEL', '2', 'campo');
      await page.getByTestId('bfl-flag-WRITE').check();
      await expectValue(page, '[data-testid=bfl-dec]', '23', 'dopo WRITE');
      await expectValue(page, '[data-testid=bfl-op-result]', '0x00000006 = 6', '23 AND 6');
    },
  });
}
