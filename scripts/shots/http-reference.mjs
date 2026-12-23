// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di http-reference.
export default async function ({ shot }) {
  await shot('http-reference.png', {
    width: 1280,
    dark: false,
    path: '/http-reference/',
    setup: async (page) => {
      await page.fill('#htr-q', 'redirect');
      await page.waitForFunction(() => !!document.querySelector('[data-testid=htr-status] tr[data-code="308"]') && !document.querySelector('[data-testid=htr-status] tr[data-code="404"]'), null, { timeout: 5000 }).catch(() => { throw new Error('ricerca redirect: 308 assente o 404 presente'); });
      const rows = await page.locator('[data-testid=htr-status] tbody tr').count();
      if (rows < 5) throw new Error('pochi codici per redirect: ' + rows);
      await page.fill('#htr-q', '.png');
      await page.waitForFunction(() => /image\/png/.test(document.querySelector('[data-testid=htr-mime] tbody tr')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => { throw new Error('.png non porta a image/png'); });
      await page.fill('#htr-q', '404');
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=htr-status] tbody tr').length === 1, null, { timeout: 5000 }).catch(() => { throw new Error('404 non unico'); });
      const t = await page.getByTestId('htr-status').innerText();
      if (!/Not Found/.test(t)) throw new Error('Not Found assente: ' + t);
      await page.fill('#htr-q', 'cache');
      await page.waitForTimeout(250);
    },
  });
}
