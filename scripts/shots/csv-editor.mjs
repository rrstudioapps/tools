// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue, must }) {
  await shot('csv-editor.png', {
    width: 1280,
    dark: false,
    path: '/csv-editor/',
    setup: async (page) => {
      await page.fill('#cve-in', 'nome;citta;anni\nAda;  Roma ;36\nBo;Milano;9\nAda;  Roma ;36\nCarla;Torino;41');
      await page.getByTestId('cve-open').click();
      await expectValue(page, '[data-testid=cve-counts]', 'Righe: 4 · mostrate dai filtri: 4 · colonne visibili: 3', 'conteggi');
      await page.getByTestId('cve-trim').click();
      await expectValue(page, '[data-testid=cve-status]', 'Celle ripulite: 2.', 'spazi');
      await page.locator('summary').first().click();
      await page.getByTestId('cve-dedupe').click();
      await expectValue(page, '[data-testid=cve-status]', 'Righe doppie eliminate: 1.', 'doppioni');
      await page.getByTestId('cve-asc-2').click();
      await expectValue(page, '[data-testid=cve-cell-0-0]', 'Bo', 'ordinamento numerico');
      await page.getByTestId('cve-undo').click();
      await expectValue(page, '[data-testid=cve-cell-0-0]', 'Ada', 'annulla');
      await page.getByTestId('cve-redo').click();
      await expectValue(page, '[data-testid=cve-cell-0-0]', 'Bo', 'ripeti');
      await page.getByTestId('cve-filter-1').fill('o');
      await expectValue(page, '[data-testid=cve-counts]', 'Righe: 3 · mostrate dai filtri: 3 · colonne visibili: 3', 'filtro');
      await page.getByTestId('cve-filter-1').fill('rom');
      await expectValue(page, '[data-testid=cve-counts]', 'Righe: 3 · mostrate dai filtri: 1 · colonne visibili: 3', 'filtro stretto');
      await page.getByTestId('cve-clear-filters').click();
      must((await page.getByTestId('cve-cell-1-1').inputValue()) === 'Roma', 'cella non ripulita');
      await page.locator('summary').first().click();
      await page.waitForTimeout(200);
    },
  });
}
