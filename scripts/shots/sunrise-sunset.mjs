// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di sunrise-sunset.
export default async function ({ shot, expectValue }) {
  await shot('sunrise-sunset.png', {
    width: 1280,
    dark: false,
    path: '/sunrise-sunset/',
    setup: async (page) => {
      // la data di oggi si imposta dopo l'idratazione: la si aspetta prima di scrivere
      await page.waitForSelector('[data-testid=snr-sunrise]');
      // notte e giorno estremi: alle Svalbard a giugno il sole non tramonta
      await page.selectOption('#snr-city', 'longyearbyen');
      await page.fill('#snr-date', '2026-06-21');
      await expectValue(page, '[data-testid=snr-length]', '24 h 00 min', 'durata alle Svalbard');
      await expectValue(page, '[data-testid=snr-sunset]', '—', 'tramonto alle Svalbard');
      await page.fill('#snr-lat', '95');
      await page.waitForSelector('[data-testid=snr-error]');
      await page.selectOption('#snr-city', 'roma');
      await expectValue(page, '[data-testid=snr-sunrise]', '05:35', 'alba a Roma');
      await expectValue(page, '[data-testid=snr-noon]', '13:12', 'mezzogiorno a Roma');
      await expectValue(page, '[data-testid=snr-sunset]', '20:49', 'tramonto a Roma');
      await expectValue(page, '[data-testid=snr-length]', '15 h 14 min', 'durata a Roma');
      await expectValue(page, '[data-testid=snr-dawn-civil]', '05:00', 'crepuscolo civile');
      const rows = await page.locator('[data-testid=snr-month] tbody tr').count();
      if (rows !== 30) throw new Error('righe di giugno: ' + rows);
      await page.waitForTimeout(150);
    },
  });
}
