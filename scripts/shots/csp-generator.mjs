// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di csp-generator.
export default async function ({ shot, expectValue }) {
  await shot('csp-generator.png', {
    width: 1280,
    dark: false,
    path: '/csp-generator/',
    setup: async (page) => {
      const tab = (name) => page.getByRole('button', { name, exact: true }).click();
      // hash (vettore FIPS di «abc») e aggiunta al costruttore
      await tab('Hash inline');
      await page.fill('#cspg-code', 'abc');
      await page.getByTestId('cspg-hash').click();
      await expectValue(page, '[data-testid=cspg-hash-value]', "'sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0='", 'hash');
      await page.getByTestId('cspg-add').click();
      await expectValue(page, '[data-testid=cspg-added]', 'Aggiunto a script-src nel costruttore.', 'aggiunta');
      // analisi
      await tab('Analizza');
      await page.fill('#cspg-input', "Content-Security-Policy: default-src 'self'; script-src 'unsafe-inline' *");
      await page.waitForSelector('[data-testid=cspg-analysis]');
      const found = await page.getByTestId('cspg-analysis').innerText();
      for (const needle of ["'unsafe-inline'", '«*»', 'frame-ancestors']) {
        if (!found.includes(needle)) throw new Error('analisi senza ' + needle + ': ' + found);
      }
      // costruttore
      await tab('Costruisci');
      await expectValue(page, '#cspg-script-src', "'self' 'sha256-ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0='", 'campo script-src');
      await page.getByTestId('cspg-preset-balanced').click();
      await expectValue(
        page,
        '[data-testid=cspg-output]',
        "Content-Security-Policy: default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
        'policy',
      );
      await expectValue(page, '[data-testid=cspg-clean]', 'Nessun problema tra quelli controllati.', 'controlli');
      await page.waitForTimeout(200);
    },
  });
}
