// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di vector-calculator.
export default async function ({ shot, expectValue }) {
  await shot('vector-calculator.png', {
    width: 1280,
    dark: false,
    path: '/vector-calculator/',
    setup: async (page) => {
      await page.fill('#vec-a', '1 0 0');
      await page.fill('#vec-b', '0 1 0');
      await page.fill('#vec-c', '0 0 1');
      await expectValue(page, '[data-testid=vec-res-cross]', '(0; 0; 1)', 'prodotto vettoriale');
      await expectValue(page, '[data-testid=vec-res-triple]', '1', 'prodotto misto');
      await page.fill('#vec-b', '0 1');
      await page.waitForSelector('[data-testid=vec-error]');
      // stato finale: nel piano, con il disegno
      await page.fill('#vec-a', '4 1');
      await page.fill('#vec-b', '1 3');
      await page.fill('#vec-c', '');
      await expectValue(page, '[data-testid=vec-res-sum]', '(5; 4)', 'somma');
      await expectValue(page, '[data-testid=vec-res-dot]', '7', 'prodotto scalare');
      await expectValue(page, '[data-testid=vec-res-cross]', '11', 'componente z');
      await page.waitForSelector('[data-testid=vec-plot]');
    },
  });
}
