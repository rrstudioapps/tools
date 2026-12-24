// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di meeting-minutes.
export default async function ({ shot, expectValue }) {
  await shot('meeting-minutes.png', {
    width: 1280,
    dark: false,
    path: '/meeting-minutes/',
    setup: async (page) => {
      await page.fill('#mmt-title', 'Riunione di progetto');
      await page.fill('#mmt-date', '2026-03-05');
      await page.fill('#mmt-start', '18:00');
      await page.fill('#mmt-end', '17:00');
      await page.waitForSelector('[data-testid=mmt-time-error]');
      await page.fill('#mmt-end', '19:30');
      await expectValue(page, '[data-testid=mmt-duration]', 'Durata: 1 h 30 min', 'durata');
      await page.fill('#mmt-present', 'Anna Verdi\nLuca Neri');
      await page.fill('#mmt-agenda', 'Stato dei lavori\nPreventivo');
      await page.fill('#mmt-decisions', 'Approvato il preventivo');
      await page.fill('#mmt-what-0', 'Inviare il verbale');
      await page.fill('#mmt-who-0', 'Luca Neri');
      await page.fill('#mmt-due-0', '2026-03-10');
      await expectValue(page, '[data-testid=mmt-preview] tbody td', 'Inviare il verbale', 'azione in anteprima');
      const download = page.waitForEvent('download');
      await page.getByTestId('mmt-pdf').click();
      const file = (await download).suggestedFilename();
      if (file !== 'verbale-2026-03-05-Riunione di progetto.pdf') throw new Error('nome del file inatteso: ' + file);
      await expectValue(page, '[data-testid=mmt-status]', 'PDF scaricato.', 'esito del PDF');
    },
  });
}
