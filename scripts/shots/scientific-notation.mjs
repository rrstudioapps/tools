// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di scientific-notation.
export default async function ({ shot, expectValue }) {
  await shot('scientific-notation.png', {
    width: 1280,
    dark: false,
    path: '/scientific-notation/',
    setup: async (page) => {
      await page.fill('#scn-value', '0,000047');
      await page.fill('#scn-unit', 'F');
      await expectValue(page, '[data-testid=scn-sci]', '4,7 × 10⁻⁵', 'notazione scientifica');
      await expectValue(page, '[data-testid=scn-eng]', '47 × 10⁻⁶', 'notazione ingegneristica');
      await expectValue(page, '[data-testid=scn-si]', '47 µF', 'prefisso SI');
      // operazione: 6,022e23 × 1,602e-19, quattro cifre per il dato meno preciso
      await page.getByRole('button', { name: 'Calcola', exact: true }).click();
      await page.fill('#scn-value', '6,022e23');
      await page.fill('#scn-b', '1,602e-19');
      await page.fill('#scn-unit', 'C');
      await expectValue(page, '[data-testid=scn-sci]', '9,647 × 10⁴', 'prodotto');
      await expectValue(page, '[data-testid=scn-si]', '96,47 kC', 'prodotto con prefisso');
    },
  });
}
