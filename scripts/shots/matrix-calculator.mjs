// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('matrix-calculator.png', {
    width: 1280,
    dark: false,
    path: '/matrix-calculator/',
    setup: async (page) => {
      await page.fill('#mtx-a', '1 2\n3 4');
      await page.selectOption('#mtx-op', 'det');
      await page.getByTestId('mtx-go').click();
      await expectValue(page, '[data-testid=mtx-value]', '-2', 'determinante');
      // inversa di 1 2 / 3 4 = -2 1 / 3/2 -1/2
      await page.selectOption('#mtx-op', 'inverse');
      await page.getByTestId('mtx-go').click();
      await page.waitForSelector('[data-testid=mtx-result]');
      await expectValue(page, '[data-testid=mtx-result] tr:nth-child(2) td:nth-child(1)', '3/2', 'inversa');
      await page.click('details summary');
    },
  });
}
