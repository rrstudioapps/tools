// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export default async function ({ shot, expectValue, must }) {
  await shot('kanban-board.png', {
    width: 1280,
    dark: false,
    path: '/kanban-board/',
    setup: async (page) => {
      await page.getByTestId('kbn-example').click();
      await expectValue(page, '[data-testid=kbn-count-0]', '3 schede', 'colonna iniziale');
      await page.getByRole('button', { name: 'Giù «Chiamare la ditta di trasporti»', exact: true }).click();
      await expectValue(page, '[data-testid=kbn-message]', '«Chiamare la ditta di trasporti» spostata in «Da fare», posizione 2.', 'spostamento');
      await page.fill('#kbn-search', 'scatoloni');
      await expectValue(page, '[data-testid=kbn-found]', 'Schede trovate: 1', 'ricerca');
      await page.fill('#kbn-search', '');
      await page.fill('[data-testid=kbn-add-1]', 'Smontare la libreria');
      await page.press('[data-testid=kbn-add-1]', 'Enter');
      await expectValue(page, '[data-testid=kbn-count-1]', '2 di 2', 'limite');
      // lasciando la pagina dall'interno del sito con modifiche viene chiesta conferma
      let asked = '';
      page.once('dialog', (d) => {
        asked = d.type();
        void d.dismiss();
      });
      await page.locator('app-header a[href="/"]').first().click();
      await page.waitForTimeout(300);
      must(asked === 'confirm', 'la richiesta di conferma compare');
      must(/^\/kanban-board\/?$/.test(new URL(page.url()).pathname), 'senza conferma non si lascia la pagina');
    },
  });
}
