// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('proto-viewer.png', {
    width: 1280,
    dark: false,
    path: '/proto-viewer/',
    setup: async (page) => {
      await page.getByTestId('prv-example').click();
      await expectValue(page, '[data-testid=prv-summary]', 'proto3 · package shop.v1 · messaggi: 3 · enum: 1 · servizi: 1', 'riepilogo');
      await expectValue(page, '[data-testid=prv-ok]', 'Nessun problema trovato dai controlli di questo strumento.', 'controlli');
      await page.fill('#prv-search', 'order');
      await expectValue(page, '[data-testid=prv-count]', 'Definizioni mostrate: 5 di 5', 'ricerca');
    },
  });
}
