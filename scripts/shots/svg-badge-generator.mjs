// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('svg-badge-generator.png', {
    width: 1280,
    dark: false,
    path: '/svg-badge-generator/',
    setup: async (page) => {
      await page.fill('#sbg-value', '');
      await page.waitForSelector('[data-testid=sbg-error]');
      await page.fill('#sbg-label', 'versione');
      await page.fill('#sbg-value', '1.4.0');
      await page.fill('#sbg-link', 'https://example.com/changelog');
      await page.fill('#sbg-icon', 'M12 2 2 22h20z');
      await page.getByRole('button', { name: 'Grande', exact: true }).click();
      await expectValue(page, '[data-testid=sbg-markdown]', '[![versione: 1.4.0](badge-versione-1-4-0.svg)](https://example.com/changelog)', 'codice Markdown');
      await page.waitForFunction(() => document.querySelector('[data-testid=sbg-preview]')?.naturalWidth > 0);
    },
  });
}
