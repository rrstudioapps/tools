// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di scale-converter.
export default async function ({ shot, expectValue }) {
  await shot('scale-converter.png', {
    width: 1280,
    dark: false,
    path: '/scale-converter/',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Trova la scala', exact: true }).click();
      await page.fill('#scv-real', '8,7');
      await page.fill('#scv-model', '10');
      await expectValue(page, '[data-testid=scv-found]', '1:87', 'scala da due misure');
      await page.getByTestId('scv-use').click();
      // 10 m a 1:87 = 10/87 m = 11,4943 cm
      await page.fill('#scv-value', '10');
      await expectValue(page, '[data-testid=scv-result]', '11,4943 cm', 'lunghezza in scala');
      await page.fill('#scv-scale', '1:0');
      await page.waitForSelector('#scv-scale-err');
      await page.selectOption('#scv-preset', '25000');
      await page.getByRole('button', { name: 'Da scala a reale', exact: true }).click();
      await page.getByRole('button', { name: 'Lunghezza', exact: true }).click();
      await page.selectOption('#scv-from', 'cm');
      await page.selectOption('#scv-to', 'km');
      await page.fill('#scv-value', '4');
      await expectValue(page, '[data-testid=scv-result]', '1 km', '4 cm a 1:25.000');
    },
  });
}
