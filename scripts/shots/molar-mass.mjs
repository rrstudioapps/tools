// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di molar-mass.
export default async function ({ shot, expectValue }) {
  await shot('molar-mass.png', {
    width: 1280,
    dark: false,
    path: '/molar-mass/',
    setup: async (page) => {
      await page.fill('#mms-formula', 'SO42-');
      await page.waitForSelector('[data-testid=mms-error]');
      await page.fill('#mms-formula', 'CuSO4·5H2O');
      await expectValue(page, '[data-testid=mms-mass]', '249,677');
      await page.fill('#mms-value', '499,354');
      await expectValue(page, '[data-testid=mms-moles]', '2');
    },
  });
}
