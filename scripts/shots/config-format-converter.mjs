// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di config-format-converter.
export default async function ({ shot }) {
  await shot('config-format-converter.png', {
    width: 1280,
    dark: false,
    path: '/config-format-converter/',
    setup: async (page) => {
      await page.fill('#cfc-in', 'name = "rrstudio"\ndebug = false\n\n[server]\nhost = "localhost"\nports = [80, 443]\n');
      await page.waitForFunction(() => /"ports": \[/.test(document.querySelector('[data-testid=cfc-out]')?.value ?? ''), null, { timeout: 5000 }).catch(() => { throw new Error('JSON non prodotto dal TOML'); });
      await page.getByRole('group', { name: 'Formato di arrivo' }).getByRole('button', { name: '.env', exact: true }).click();
      await page.waitForFunction(() => (document.querySelector('[data-testid=cfc-out]')?.value ?? '') === 'name=rrstudio\ndebug=false\nserver__host=localhost\nserver__ports__0=80\nserver__ports__1=443\n', null, { timeout: 5000 }).catch(async () => { throw new Error('.env inatteso: ' + (await page.getByTestId('cfc-out').inputValue())); });
      await page.fill('#cfc-in', 'name = "rrstudio"\ndebug = false\n\n[server\nhost = 1\n');
      await page.waitForSelector('[data-testid=cfc-error]', { timeout: 5000 });
      const e = await page.getByTestId('cfc-error').innerText();
      if (!/Riga 4/.test(e)) throw new Error('errore senza riga: ' + e);
      await page.fill('#cfc-in', 'name = "rrstudio"\ndebug = false\n\n[server]\nhost = "localhost"\nports = [80, 443]\n');
      await page.waitForSelector('[data-testid=cfc-ok]', { timeout: 5000 });
      await page.waitForTimeout(200);
    },
  });
}
