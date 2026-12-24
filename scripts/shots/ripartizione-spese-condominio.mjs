// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di ripartizione-spese-condominio.
export default async function ({ shot, expectValue }) {
  await shot('ripartizione-spese-condominio.png', {
    width: 1280,
    dark: false,
    path: '/ripartizione-spese-condominio/',
    setup: async (page) => {
      await page.fill('#rsc-table-0', 'Proprietà');
      await page.getByTestId('rsc-add-table').click();
      await page.fill('#rsc-table-1', 'Scale');
      const units = [
        ['Int. 1 Rossi', '500', '0'],
        ['Int. 2 Bianchi', '300', '600'],
        ['Int. 3 Verdi', '200', '400'],
      ];
      for (const [i, [name, a, b]] of units.entries()) {
        await page.fill(`#rsc-unit-${i}`, name);
        await page.fill(`#rsc-share-${i}-0`, a);
        await page.fill(`#rsc-share-${i}-1`, b);
      }
      await page.fill('#rsc-label-0', 'Assicurazione');
      await page.fill('#rsc-amount-0', '1.000,01');
      await page.getByTestId('rsc-add-expense').click();
      await page.fill('#rsc-label-1', 'Pulizia scale');
      await page.fill('#rsc-amount-1', '100');
      await page.selectOption('#rsc-split-1', '1');
      await page.getByTestId('rsc-add-expense').click();
      await page.fill('#rsc-label-2', 'Amministratore');
      await page.fill('#rsc-amount-2', '100');
      await page.selectOption('#rsc-split-2', '-1');
      // totale: 1000,01 + 100 + 100; unità 1: 500,01 + 0 + 33,34
      await page.waitForFunction(
        () =>
          /1\.200,01/.test(document.querySelector('[data-testid=rsc-total]')?.textContent ?? ''),
        null,
        { timeout: 5000 },
      );
      await page.waitForFunction(
        () =>
          /533,35/.test(
            document.querySelector('[data-testid=rsc-statement] tbody tr')?.textContent ?? '',
          ),
        null,
        { timeout: 5000 },
      );
      await expectValue(page, '[data-testid=rsc-statement] tbody th', 'Int. 1 Rossi');
      await page.waitForTimeout(200);
    },
  });
}
