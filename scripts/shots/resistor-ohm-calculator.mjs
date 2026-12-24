// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di resistor-ohm-calculator.
export default async function ({ shot, expectValue }) {
  await shot('resistor-ohm-calculator.png', {
    width: 1280,
    dark: false,
    path: '/resistor-ohm-calculator/',
    setup: async (page) => {
      const first = '[data-testid=roc-result] > div:first-child dd';
      const mode = (name) => page.getByRole('button', { name, exact: true }).click();
      await expectValue(page, first, '4,7 kΩ', 'bande predefinite');
      await mode('SMD');
      await page.fill('#roc-smd', '01C');
      await expectValue(page, first, '10 kΩ', 'codice EIA-96');
      await mode('Legge di Ohm');
      await page.fill('#roc-v', '12');
      await page.fill('#roc-r', '24');
      await expectValue(page, '[data-testid=roc-result] > div:nth-child(4) dd', '6 W', 'potenza');
      await mode('Valore → colori');
      await page.fill('#roc-value', '4750');
      await page.waitForSelector('[data-testid=roc-error]');
      await page.selectOption('#roc-count-r', '5');
      await expectValue(page, '[data-testid=roc-result] > div:nth-child(2) dd', 'Giallo, Viola, Verde, Marrone, Oro', 'colori a 5 bande');
      await mode('Colori');
      // il numero di bande è lo stesso delle altre schede: qui era rimasto a 5
      await page.selectOption('#roc-count', '4');
      await page.selectOption('#roc-band-2', 'orange');
      await expectValue(page, first, '47 kΩ', 'moltiplicatore arancione');
    },
  });
}
