// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('fraction-calculator.png', {
    width: 1280,
    dark: false,
    path: '/fraction-calculator/',
    setup: async (page) => {
      await page.fill('#frc-a', '1/0');
      await page.fill('#frc-b', '1');
      await expectValue(page, '[data-testid=frc-error]', 'Il denominatore non può essere zero.', 'errore denominatore');
      await page.getByRole('button', { name: 'Semplifica e converti', exact: true }).click();
      await page.fill('#frc-x', '0,1(6)');
      await expectValue(page, '[data-testid=frc-result]', '1/6', 'periodico');
      await page.getByRole('button', { name: 'Operazioni', exact: true }).click();
      await page.fill('#frc-a', '1 3/4');
      await page.fill('#frc-b', '5/6');
      await expectValue(page, '[data-testid=frc-result]', '31/12', 'somma');
      await expectValue(page, '[data-testid=frc-mixed]', '2 7/12', 'numero misto');
      await expectValue(page, '[data-testid=frc-decimal]', '2,58(3)', 'decimale periodico');
    },
  });
}
