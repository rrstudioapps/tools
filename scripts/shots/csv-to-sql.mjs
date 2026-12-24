// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di csv-to-sql.
export default async function ({ shot, expectValue }) {
  await shot('csv-to-sql.png', {
    width: 1280,
    dark: false,
    path: '/csv-to-sql/',
    setup: async (page) => {
      await page.fill('#c2s-input', "id;nome;prezzo;cap\n1;Anna D'Amico;9,50;00100\n2;;10;20100");
      await page.fill('#c2s-table', 'clienti');
      await expectValue(page, '[data-testid=c2s-summary]', 'Righe di dati: 2. Colonne: 4.', 'riepilogo');
      await page.waitForFunction(() => (document.querySelector('[data-testid=c2s-output]')?.textContent ?? '').includes("(1, 'Anna D''Amico', 9.50, '00100')"), null, { timeout: 5000 }).catch(() => { throw new Error('riga SQL attesa assente'); });
      const sql = await page.getByTestId('c2s-output').innerText();
      if (!sql.includes('"prezzo" NUMERIC(4, 2)') || !sql.includes('INSERT INTO "clienti"')) throw new Error('script inatteso: ' + sql);
      await page.selectOption('#c2s-dialect', 'mysql');
      await page.waitForFunction(() => (document.querySelector('[data-testid=c2s-output]')?.textContent ?? '').includes('INSERT INTO `clienti`'), null, { timeout: 5000 }).catch(() => { throw new Error('dialetto MySQL non applicato'); });
      await page.waitForTimeout(200);
    },
  });
}
