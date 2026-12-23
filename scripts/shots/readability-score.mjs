// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di readability-score.
export default async function ({ shot, expectValue }) {
  await shot('readability-score.png', {
    width: 1280,
    dark: false,
    path: '/readability-score/',
    setup: async (page) => {
      await page.fill('#rdb-text', 'Il gatto dorme sul divano. Il cane corre nel giardino e abbaia forte. La casa è grande e luminosa.');
      await expectValue(page, '[data-testid=rdb-words]', '19', 'parole del testo di esempio');
      await expectValue(page, '[data-testid=rdb-sentences]', '3', 'frasi del testo di esempio');
      await expectValue(page, '[data-testid=rdb-letters]', '77', 'lettere del testo di esempio');
      // Gulpease = 89 + (300·3 − 10·77) / 19 = 95,8
      await expectValue(page, '[data-testid=rdb-gulpease]', '95,8', 'indice Gulpease');
      await expectValue(page, '[data-testid=rdb-read]', '0:06', 'tempo di lettura a 200 parole/min');
      // soglia a 6 parole: solo la frase di 8 parole la supera
      await page.fill('#rdb-long', '6');
      await page.waitForSelector('[data-testid=rdb-longs] li');
      const longs = await page.locator('[data-testid=rdb-longs] li').count();
      if (longs !== 1) throw new Error('frasi lunghe attese 1, trovate ' + longs);
      // velocità non valida: errore segnalato
      await page.fill('#rdb-wpm', '5');
      await page.waitForSelector('[data-testid=rdb-wpm-error]');
      await page.fill('#rdb-wpm', '');
      // inglese: compaiono Flesch e Flesch-Kincaid
      await page.getByRole('button', { name: 'Inglese', exact: true }).click();
      await page.waitForSelector('[data-testid=rdb-flesch-box]');
      await page.getByRole('button', { name: 'Italiano', exact: true }).click();
      await page.waitForSelector('[data-testid=rdb-gulpease-box]');
      await page.waitForTimeout(200);
    },
  });
}
