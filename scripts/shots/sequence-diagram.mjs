// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export default async function ({ shot, expectValue }) {
  await shot('sequence-diagram.png', {
    width: 1280,
    dark: false,
    path: '/sequence-diagram/',
    setup: async (page) => {
      await page.fill('#sqd-text', 'A -> B: ciao\nboh');
      await expectValue(page, '[data-testid=sqd-error]', 'Riga 2: non riconosco «boh».', 'errore con riga');
      await page.getByTestId('sqd-example').click();
      await expectValue(page, '[data-testid=sqd-count]', 'Partecipanti: 3 · messaggi: 8', 'conteggio');
    },
  });
}
