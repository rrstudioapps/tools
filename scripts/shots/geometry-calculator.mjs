// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di geometry-calculator.
export default async function ({ shot, expectValue }) {
  await shot('geometry-calculator.png', {
    width: 1280,
    dark: false,
    path: '/geometry-calculator/',
    setup: async (page) => {
      const first = '[data-testid=geo-value]';
      await expectValue(page, first, '25 cm²', 'area del quadrato');
      await page.selectOption('#geo-shape', 'annulus');
      await page.fill('#geo-dim-r', '8');
      await page.waitForSelector('[data-testid=geo-error]');
      await page.selectOption('#geo-shape', 'cylinder');
      await expectValue(page, first, '282,743339 cm³', 'volume del cilindro');
      await page.fill('#geo-target', '1000');
      await expectValue(page, '[data-testid=geo-inverse]', '5,641896 cm', 'raggio dal volume');
      await page.getByTestId('geo-use').click();
      await expectValue(page, first, '1.000 cm³', 'volume con il raggio ricavato');
      await page.waitForTimeout(200);
    },
  });
}
