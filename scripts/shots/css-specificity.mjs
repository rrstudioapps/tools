// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di css-specificity.
export default async function ({ shot, expectValue }) {
  await shot('css-specificity.png', {
    width: 1280,
    dark: false,
    path: '/css-specificity/',
    setup: async (page) => {
      const first = '[data-testid=csy-list] > li:first-child [data-testid=csy-value]';
      await page.fill('#csy-in', 'a >');
      await page.waitForSelector('[data-testid=csy-errors]');
      await page.fill('#csy-in', 'nav ul li a:hover\n#menu .item a\n:where(#menu) a.active');
      await expectValue(page, first, '(1, 1, 1)', 'più specifico');
      await page.getByRole('button', { name: 'Come scritti', exact: true }).click();
      await expectValue(page, first, '(0, 1, 4)', 'ordine di scrittura');
      await page.getByRole('button', { name: 'Per specificità', exact: true }).click();
      await expectValue(page, first, '(1, 1, 1)', 'di nuovo per specificità');
      await page.locator('[data-testid=csy-list] summary').first().click();
      await page.waitForTimeout(150);
    },
  });
}
