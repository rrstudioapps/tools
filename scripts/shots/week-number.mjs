// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di week-number.
export default async function ({ shot, expectValue }) {
  await shot('week-number.png', {
    width: 1280,
    dark: false,
    path: '/week-number/',
    setup: async (page) => {
      // "oggi" fisso: lo screenshot non dipende dal giorno in cui si fa
      await page.clock.setFixedTime(new Date('2026-12-07T10:00:00Z'));
      await page.getByTestId('wkn-today').click();
      await expectValue(page, '[data-testid=wkn-week]', 'Settimana 50 del 2026', 'oggi');
      await page.fill('#wkn-date', '2027-01-01');
      await expectValue(page, '[data-testid=wkn-week]', 'Settimana 53 del 2026', 'a cavallo d’anno');
      await expectValue(page, '[data-testid=wkn-isoDate]', '2026-W53-5', 'formato settimana');
      await page.fill('#wkn-num', '54');
      await page.waitForSelector('#wkn-range.tool-error');
      await page.fill('#wkn-date', '2026-12-31');
      await expectValue(page, '[data-testid=wkn-jdn]', '2461406', 'giorno giuliano');
      await expectValue(page, '[data-testid=wkn-ordinal]', '26365', 'data giuliana');
    },
  });
}
