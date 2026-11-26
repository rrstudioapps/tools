// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, must }) {
  await shot('robots-txt-generator.png', {
    width: 1280,
    dark: false,
    path: '/robots-txt-generator/',
    setup: async (page) => {
      await page.fill('#rbt-disallow-0', '/admin/\nprivato');
      await page.fill('#rbt-allow-0', '/admin/public/');
      await page.fill('#rbt-sitemaps', 'https://example.com/sitemap.xml');
      await page.getByTestId('rbt-ai').check();
      await page.waitForFunction(() => document.querySelector('[data-testid=rbt-out]')?.textContent?.includes('GPTBot'));
      const out = (await page.getByTestId('rbt-out').textContent()) ?? '';
      must(out.startsWith('User-agent: *\nAllow: /admin/public/\nDisallow: /admin/\nDisallow: privato\n'), 'robots.txt inatteso: ' + out.slice(0, 120));
      must(out.trimEnd().endsWith('Sitemap: https://example.com/sitemap.xml'), 'Sitemap non in fondo');
      const issues = (await page.getByTestId('rbt-issues').textContent()) ?? '';
      must(/«privato» deve iniziare con \//.test(issues), 'avviso sul percorso senza /: ' + issues);
      await page.getByRole('button', { name: 'sitemap.xml', exact: true }).click();
      await page.fill('#rbt-urls', 'https://example.com/\nhttps://example.com/chi-siamo?a=1&b=2\n/relativo');
      await page.fill('#rbt-lastmod', '2026-01-31');
      await page.waitForFunction(() => document.querySelector('[data-testid=rbt-sm-out]')?.textContent?.includes('<lastmod>2026-01-31</lastmod>'));
      const xml = (await page.getByTestId('rbt-sm-out').textContent()) ?? '';
      must(xml.includes('a=1&amp;b=2'), 'escape XML mancante');
      const sm = (await page.getByTestId('rbt-sm-issues').textContent()) ?? '';
      must(/Riga 3/.test(sm), 'errore sulla riga 3 mancante: ' + sm);
      await page.waitForTimeout(150);
    },
  });
}
