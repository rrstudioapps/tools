// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue, must }) {
  await shot('hreflang-generator.png', {
    width: 1280,
    dark: false,
    path: '/hreflang-generator/',
    setup: async (page) => {
      await page.getByTestId('hrl-example').click();
      await page.waitForFunction(() => document.querySelector('[data-testid=hrl-out]')?.textContent?.includes('hreflang="x-default"'));
      const out = (await page.getByTestId('hrl-out').textContent()) ?? '';
      must(out.split('\n').length === 4, 'attesi 4 tag: ' + out);
      must(out.includes('<link rel="alternate" hreflang="en-GB" href="https://example.com/en-gb/" />'), 'tag en-GB mancante');
      await page.getByRole('button', { name: 'Verifica sitemap', exact: true }).click();
      await page.fill('#hrl-xml', '<urlset><url><loc>https://a.it/</loc><xhtml:link rel="alternate" hreflang="it" href="https://a.it/"/></url></urlset>');
      await expectValue(page, '[data-testid=hrl-stats]', 'Pagine lette: 1. Link alternativi: 1.', 'conteggi');
      await page.getByRole('button', { name: 'Genera', exact: true }).click();
      await page.fill('#hrl-text', 'it https://example.com/it/\nen https://example.com/en/\nen-UK https://example.com/en-gb/\nx-default https://example.com/');
      await page.waitForFunction(() => document.querySelector('[data-testid=hrl-issues]')?.textContent?.includes('en-GB'));
      await page.waitForTimeout(150);
    },
  });
}
