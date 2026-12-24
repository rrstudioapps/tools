// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue, must }) {
  await shot('redirect-generator.png', {
    width: 1280,
    dark: false,
    path: '/redirect-generator/',
    setup: async (page) => {
      await page.getByTestId('rdg-example').click();
      await expectValue(page, '[data-testid=rdg-count]', 'Regole valide: 4', 'numero di regole');
      await page.getByRole('button', { name: 'nginx', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('[data-testid=rdg-out]')?.textContent?.startsWith('location'));
      const ng = (await page.getByTestId('rdg-out').textContent()) ?? '';
      must(ng.includes('location = /vecchio-blog { return 301 /notizie$is_args$args; }'), 'catena non accorciata: ' + ng);
      await page.getByRole('button', { name: 'Apache', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('[data-testid=rdg-out]')?.textContent?.startsWith('RewriteEngine On'));
      const ap = (await page.getByTestId('rdg-out').textContent()) ?? '';
      must(ap.includes('RewriteRule ^offerta$ /promo [R=302,L,NE]'), 'regola 302 mancante: ' + ap);
      const issues = (await page.getByTestId('rdg-issues').textContent()) ?? '';
      must(/catena accorciata/.test(issues), 'avviso catena mancante: ' + issues);
      await page.waitForTimeout(150);
    },
  });
}
