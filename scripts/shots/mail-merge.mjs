// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di mail-merge.
export default async function ({ shot, expectValue, must }) {
  await shot('mail-merge.png', {
    width: 1280,
    dark: false,
    path: '/mail-merge/',
    setup: async (page) => {
      await page.getByTestId('mmg-example').click();
      await expectValue(page, '[data-testid=mmg-summary]', 'Documenti pronti: 2.');
      await expectValue(page, '[data-testid=mmg-filename]', 'Nome del file: lettera-Ada Rossi.txt');
      await page.getByTestId('mmg-next').click();
      await expectValue(page, '[data-testid=mmg-position]', 'Riga 2 di 2');
      const second = await page.getByTestId('mmg-preview').textContent();
      must(/un’unica soluzione/.test(second) && /Città: non indicata/.test(second), 'seconda riga: ' + second);
      await page.getByTestId('mmg-prev').click();
      await page.waitForFunction(() => document.querySelector('[data-testid=mmg-preview]')?.textContent?.includes('due rate'));
    },
  });
}
