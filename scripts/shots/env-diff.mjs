// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di env-diff.
export default async function ({ shot, expectValue }) {
  await shot('env-diff.png', {
    width: 1280,
    dark: false,
    path: '/env-diff/',
    setup: async (page) => {
      await page.fill('#evd-a', 'API_URL=https://a.example\nDEBUG=true\nDB_PASS=hunter2\nOLD=1\nSAME=ok');
      await page.fill('#evd-b', 'API_URL=https://b.example\nDEBUG=true\nDB_PASS=hunter2x\nNEW=2\nSAME=ok\nDEBUG=false');
      await expectValue(page, '[data-testid=evd-count-added]', '1', 'chiavi aggiunte');
      await expectValue(page, '[data-testid=evd-count-removed]', '1', 'chiavi rimosse');
      await expectValue(page, '[data-testid=evd-count-changed]', '3', 'chiavi cambiate');
      await expectValue(page, '[data-testid=evd-count-same]', '1', 'chiavi uguali');
      const masked = await page.getByTestId('evd-table').innerText();
      if (/hunter2|example/.test(masked)) throw new Error('i valori non sono mascherati: ' + masked);
      if (!/•{4}/.test(masked)) throw new Error('segnaposto della maschera assente');
      const warn = await page.getByTestId('evd-warnings').innerText();
      if (!/DEBUG/.test(warn)) throw new Error('chiave duplicata non segnalata: ' + warn);
      await page.getByTestId('evd-mask').uncheck();
      await page.waitForFunction(() => /hunter2x/.test(document.querySelector('[data-testid=evd-table]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => { throw new Error('valori non mostrati senza maschera'); });
      await page.getByTestId('evd-mask').check();
      await page.waitForFunction(() => !/hunter2/.test(document.querySelector('[data-testid=evd-table]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => { throw new Error('maschera non riattivata'); });
      await page.waitForTimeout(200);
    },
  });
}
