// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('po-file-viewer.png', {
    width: 1280,
    dark: false,
    path: '/po-file-viewer/',
    setup: async (page) => {
      await page.getByTestId('pof-example').click();
      await expectValue(page, '[data-testid=pof-total]', '6', 'voci');
      await expectValue(page, '[data-testid=pof-translated]', '4', 'tradotte');
      await expectValue(page, '[data-testid=pof-issues]', '1', 'voci con avvisi');
      // «Settings» è l'unica voce senza traduzione
      await page.selectOption('#pof-filter', 'untranslated');
      await expectValue(page, '[data-testid=pof-found]', '1 voce', 'voci da tradurre');
      await page.fill('[data-testid=pof-translation]', 'Impostazioni');
      await expectValue(page, '[data-testid=pof-translated]', '5', 'tradotte dopo la modifica');
      await expectValue(page, '[data-testid=pof-percent]', 'Completato al 83%', 'percentuale');
      await page.selectOption('#pof-filter', 'issues');
      await expectValue(page, '[data-testid=pof-found]', '1 voce', 'voci con avvisi');
    },
  });
}
