// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('rrule-generator.png', {
    width: 1280,
    dark: false,
    path: '/rrule-generator/',
    setup: async (page) => {
      await page.selectOption('#rrl-freq', 'MONTHLY');
      await page.getByTestId('rrl-day-0').uncheck();
      await page.selectOption('#rrl-position', '-1');
      await page.selectOption('#rrl-pickday', '4');
      await page.getByTestId('rrl-add').click();
      await page.selectOption('#rrl-end', 'count');
      await page.fill('#rrl-count', '6');
      await expectValue(page, '[data-testid=rrl-rule]', 'FREQ=MONTHLY;BYDAY=-1FR;COUNT=6', 'regola');
      await expectValue(page, '[data-testid=rrl-meaning]', "Ogni mese, l'ultimo venerdì del mese, per 6 volte.", 'spiegazione');
      // il 4 gennaio 2027 non è l'ultimo venerdì: l'avviso propone il 29
      await page.getByRole('button', { name: 'Usa la prima data della regola', exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('[data-testid=rrl-warn]'));
      await expectValue(page, '[data-testid=rrl-dates] li:first-child', 'ven 29 gennaio 2027', 'prima data');
    },
  });
}
