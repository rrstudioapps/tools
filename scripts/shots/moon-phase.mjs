// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di moon-phase.
export default async function ({ shot, expectValue }) {
  await shot('moon-phase.png', {
    width: 1280,
    dark: false,
    path: '/moon-phase/',
    setup: async (page) => {
      // data e ora correnti si impostano dopo l'idratazione: le si aspetta prima di scrivere
      await page.waitForSelector('[data-testid=moo-phase]');
      await page.fill('#moo-date', '2026-01-10');
      await page.fill('#moo-time', '12:00');
      await expectValue(page, '[data-testid=moo-phase]', 'Ultimo quarto', 'fase');
      await expectValue(page, '[data-testid=moo-age]', '21,4 giorni', 'età');
      // 51,6% in UTC, 52,0% un'ora prima: dipende dal fuso della macchina
      const lit = (await page.getByTestId('moo-illumination').innerText()).trim();
      if (!/^5[0-3](,\d)?%$/.test(lit)) throw new Error('illuminazione: ' + lit);
      const days = await page.locator('[data-testid=moo-calendar] button').count();
      if (days !== 31) throw new Error('giorni di gennaio: ' + days);
      const events = await page.locator('[data-testid=moo-events] li').count();
      if (events !== 4) throw new Error('fasi di gennaio: ' + events);
      await page.getByTestId('moo-following').click();
      await expectValue(page, '#moo-date', '2026-02-10', 'mese successivo');
      await page.getByTestId('moo-prev').click();
      await expectValue(page, '#moo-date', '2026-01-10', 'mese precedente');
      await page.waitForTimeout(150);
    },
  });
}
