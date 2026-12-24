// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di function-plotter.
export default async function ({ shot, expectValue }) {
  await shot('function-plotter.png', {
    width: 1280,
    dark: false,
    path: '/function-plotter/',
    setup: async (page) => {
      await page.fill('#fpl-f1', 'x^2');
      await page.fill('#fpl-f2', '2x+3');
      await expectValue(page, '[data-testid=fpl-cross-0]', 'f1 ∩ f2: (-1; 1) · (3; 9)', 'intersezioni');
      await expectValue(page, '[data-testid=fpl-zero-f2]', 'f2: -1,5', 'zero della retta');
      await page.fill('#fpl-f1', 'x+');
      await page.waitForSelector('[data-testid=fpl-err1]');
      await page.fill('#fpl-f1', 'x^2-4');
      await expectValue(page, '[data-testid=fpl-zero-f1]', 'f1: -2 · 2', 'zeri della parabola');
      await page.getByTestId('fpl-zoom-out').click();
      await expectValue(page, '#fpl-xmax', '20', 'zoom');
      await page.getByTestId('fpl-reset').click();
      await page.getByTestId('fpl-add').click();
      await page.fill('#fpl-f3', '4/x');
      await page.waitForSelector('[data-testid=fpl-curve3]', { state: 'attached' });
    },
  });
}
