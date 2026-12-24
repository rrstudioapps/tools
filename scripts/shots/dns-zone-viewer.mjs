// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('dns-zone-viewer.png', {
    width: 1280,
    dark: false,
    path: '/dns-zone-viewer/',
    setup: async (page) => {
      await page.getByTestId('dzv-sample').click();
      // l'esempio ha 10 record e un solo avviso (il punto finale dimenticato)
      await expectValue(page, '[data-testid=dzv-summary]', 'Record: 10 · errori: 0 · avvisi: 1', 'riepilogo della zona');
      await page.waitForSelector('[data-testid=dzv-table-CNAME]');
    },
  });
}
