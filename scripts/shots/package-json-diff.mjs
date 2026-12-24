// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue, must }) {
  await shot('package-json-diff.png', {
    width: 1280,
    dark: false,
    path: '/package-json-diff/',
    setup: async (page) => {
      await page.getByTestId('pjd-example').click();
      await page.waitForSelector('[data-testid=pjd-row]');
      await expectValue(page, '[data-testid=pjd-summary] strong', 'Potenzialmente incompatibili: 2.', 'salti incompatibili');
      must((await page.getByTestId('pjd-row').count()) === 9, 'attese 9 dipendenze');
      must((await page.getByTestId('pjd-field').count()) === 4, 'attesi 4 altri campi');
    },
  });
}
