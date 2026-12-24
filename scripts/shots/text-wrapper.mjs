// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di text-wrapper.
export default async function ({ shot, expectValue }) {
  await shot('text-wrapper.png', {
    width: 1280,
    dark: false,
    path: '/text-wrapper/',
    setup: async (page) => {
      // unione righe
      await page.getByRole('button', { name: 'Unisci righe', exact: true }).click();
      await page.fill('#twr-input', 'mele\npere\n\nuva');
      await page.fill('#twr-separator', ', ');
      await expectValue(page, '#twr-output', 'mele, pere, uva', 'unione');
      // prefisso
      await page.getByRole('button', { name: 'Rientri e prefissi', exact: true }).click();
      await page.fill('#twr-prefix', '> ');
      await expectValue(page, '#twr-output', '> mele\n> pere\n\n> uva', 'prefisso');
      // errore sulla larghezza
      await page.getByRole('button', { name: 'A capo', exact: true }).click();
      await page.fill('#twr-width', '0');
      await page.waitForSelector('[data-testid=twr-error]');
      await page.fill('#twr-width', '10');
      await page.fill('#twr-input', 'the quick brown fox jumps over');
      await expectValue(page, '#twr-output', 'the quick\nbrown fox\njumps over', 'a capo');
      await expectValue(page, '[data-testid=twr-stats]', 'Righe: 3. Riga più lunga: 10 colonne.', 'conteggi');
      // stato finale
      await page.fill('#twr-width', '40');
      await page.fill(
        '#twr-input',
        'Il testo in solo testo delle email si manda a capo di solito a settantadue colonne. Qui ne bastano quaranta.\n\nIl secondo paragrafo resta separato dal primo.',
      );
      await page.getByRole('button', { name: 'Giustifica', exact: true }).click();
      await page.waitForFunction(() => {
        const lines = document.querySelector('#twr-output').value.split('\n');
        return lines.length > 4 && lines[0].length === 40;
      });
    },
  });
}
