// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue, must }) {
  await shot('regex-string-generator.png', {
    width: 1280,
    dark: false,
    path: '/regex-string-generator/',
    setup: async (page) => {
      const pattern = '[A-Z]{3}-\\d{4}';
      await page.fill('#rgs-pattern', pattern);
      await page.fill('#rgs-seed', 'demo');
      await page.getByTestId('rgs-run').click();
      await page.waitForSelector('[data-testid=rgs-miss] li');
      await expectValue(page, '[data-testid=rgs-used-seed]', 'demo', 'seme usato');
      const matches = await page.locator('[data-testid=rgs-match] code').allTextContents();
      const misses = await page.locator('[data-testid=rgs-miss] code').allTextContents();
      must(matches.length === 10 && matches.every((s) => /^[A-Z]{3}-\d{4}$/.test(s)), `stringhe valide inattese: ${matches.join(', ')}`);
      must(misses.length > 0 && misses.every((s) => !/^[A-Z]{3}-\d{4}$/.test(s)), `stringhe non valide inattese: ${misses.join(', ')}`);
    },
  });
}
