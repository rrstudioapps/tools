// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('fuel-mix-calculator.png', {
    width: 1280,
    dark: false,
    path: '/fuel-mix-calculator/',
    setup: async (page) => {
      // 5 litri a 1:25 portati a 1:50: servono altri 5 litri di benzina
      await page.getByRole('button', { name: 'Correggi', exact: true }).click();
      await expectValue(page, '[data-testid=fmx-out-addFuel]', '5 l');
      await page.getByRole('button', { name: 'Miscela', exact: true }).click();
      await page.getByRole('button', { name: '1:40', exact: true }).click();
      await expectValue(page, '[data-testid=fmx-out-oil]', '125 ml');
      await expectValue(page, '[data-testid=fmx-out-total]', '5,125 l');
    },
  });
}
