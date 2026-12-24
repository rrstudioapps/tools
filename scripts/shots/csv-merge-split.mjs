// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue, must }) {
  await shot('csv-merge-split.png', {
    width: 1280,
    dark: false,
    path: '/csv-merge-split/',
    setup: async (page) => {
      const csv = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
      await page.setInputFiles('app-file-drop input[type=file]', [
        csv('clienti.csv', 'id,nome\n1,Ada\n2,Bo\n3,Carla'),
        csv('ordini.csv', 'id,prodotto\n1,penna\n1,libro\n3,zaino'),
      ]);
      await expectValue(page, '[data-testid=cms-summary]', 'Risultato. Righe: 6, colonne: 3. I file hanno colonne diverse: dove mancano, le celle restano vuote.', 'unione');
      await page.getByRole('button', { name: 'Dividi', exact: true }).click();
      await page.fill('#cms-per-file', '2');
      await expectValue(page, '[data-testid=cms-summary]', 'Risultato. Righe: 3, colonne: 2. File nello ZIP: 2.', 'divisione');
      await page.getByRole('button', { name: 'Join', exact: true }).click();
      await expectValue(page, '[data-testid=cms-summary]', 'Risultato. Righe: 3, colonne: 3. Righe del primo file senza corrispondenza: 1.', 'join inner');
      await page.selectOption('#cms-join', 'left');
      await expectValue(page, '[data-testid=cms-summary]', 'Risultato. Righe: 4, colonne: 3. Righe del primo file senza corrispondenza: 1.', 'join left');
      must(/zaino/.test(await page.getByTestId('cms-preview').innerText()), 'anteprima senza i dati del join');
      await page.waitForTimeout(200);
    },
  });
}
