// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Ruota dei nomi e tombola dentro «Numeri casuali», poi le aggiunte a età e fusi orari.
export default async function ({ shot, expectValue }) {
  await shot('random-number-generator-wheel.png', {
    width: 1280,
    dark: false,
    path: '/random-number-generator/',
    setup: async (page) => {
      const seg = (name) => page.getByRole('button', { name, exact: true });
      await seg('Tombola').click();
      for (let i = 1; i <= 5; i++) {
        await page.getByTestId('wt-draw').click();
        await expectValue(page, '[data-testid=wt-count]', `Usciti ${i} su 90`);
      }
      if ((await page.locator('[data-testid=wt-board] li.on').count()) !== 5) throw new Error('tabellone: attesi 5 numeri segnati');
      await seg('Ruota').click();
      // una sola voce possibile: l'esito è certo e lo screenshot ripetibile
      await page.fill('#wt-list', 'Anna');
      await page.getByTestId('wt-unique').check();
      await page.getByTestId('wt-spin').click();
      await page.waitForFunction("document.querySelector('[data-testid=wt-result]')?.textContent.includes('Anna')", null, { timeout: 10000 });
      await page.getByTestId('wt-spin').click();
      await page.waitForSelector('[data-testid=wt-error]');
      await page.fill('#wt-list', 'Anna\nBruno*3\nCarla\nDavide\nElena');
      await page.waitForFunction("document.querySelectorAll('[data-testid=wt-wheel] path').length === 5");
      await page.waitForTimeout(150);
    },
  });
  await shot('date-calculator-age.png', {
    width: 1280,
    dark: false,
    path: '/date-calculator/',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Età e compleanno', exact: true }).click();
      await page.fill('#dc-birth', '1990-05-15');
      await page.fill('#dc-ref', '2026-12-07');
      await page.fill('#dc-birth2', '1992-05-15');
      await page.waitForFunction("/Toro/.test(document.querySelector('[data-testid=dc-table]')?.textContent ?? '')");
      const t = await page.getByTestId('dc-table').innerText();
      for (const x of ['martedì', 'Toro', 'Cavallo', 'la prima persona è più grande']) if (!t.includes(x)) throw new Error('età: manca «' + x + '» in ' + t);
    },
  });
}
