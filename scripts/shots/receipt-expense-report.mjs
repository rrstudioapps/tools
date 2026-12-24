// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di receipt-expense-report.
export default async function ({ shot, expectValue }) {
  await shot('receipt-expense-report.png', {
    width: 1280,
    dark: false,
    path: '/receipt-expense-report/',
    setup: async (page) => {
      await page.fill('#rcx-payer', 'Mario Rossi');
      await page.fill('#rcx-payee', 'Anna Verdi');
      await page.fill('#rcx-amount', '1.234,56');
      await expectValue(page, '[data-testid=rcx-words]', 'euro milleduecentotrentaquattro/56', 'importo in lettere');
      // nota spese: 140 km × 0,42 = 58,80 più un pranzo da 12,50 = 71,30; anticipo 100 → da restituire 28,70
      await page.getByRole('button', { name: 'Nota spese', exact: true }).click();
      await page.fill('#rcx-title', 'Trasferta a Milano');
      await page.fill('#rcx-rate', '0,42');
      await page.fill('#rcx-advance', '100');
      await page.selectOption('#rcx-category-0', 'km');
      await page.fill('#rcx-km-0', '140');
      await page.fill('#rcx-date-0', '2026-03-05');
      await page.fill('#rcx-desc-0', 'Torino – Milano');
      await page.getByTestId('rcx-add-row').click();
      await page.waitForSelector('#rcx-desc-1');
      await page.selectOption('#rcx-category-1', 'meals');
      await page.fill('#rcx-amount-1', '12,50');
      await page.fill('#rcx-desc-1', 'Pranzo');
      const flat = async (id, expected) => {
        await page.waitForFunction(
          ([s, v]) => document.querySelector(s)?.textContent?.replace(/\u00a0/g, ' ').trim() === v,
          [`[data-testid=${id}]`, expected],
          { timeout: 5000 },
        );
      };
      await flat('rcx-total', '71,30 €');
      await flat('rcx-balance', '28,70 €');
      const download = page.waitForEvent('download');
      await page.getByTestId('rcx-pdf').click();
      const file = (await download).suggestedFilename();
      if (file !== 'nota-spese.pdf') throw new Error('nome del file inatteso: ' + file);
      await expectValue(page, '[data-testid=rcx-status]', 'PDF scaricato.', 'esito del PDF');
    },
  });
}
