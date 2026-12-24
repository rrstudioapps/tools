// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di ics-viewer: incolla un calendario, controlla tabella, ricorrenza, date successive e CSV.
export default async function ({ shot, expectValue }) {
  const need = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-CALNAME:Lavoro',
    'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Riunione di progetto', 'LOCATION:Sala 2', 'DTSTART;TZID=Europe/Rome:20260302T093000',
    'DTEND;TZID=Europe/Rome:20260302T103000', 'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=10', 'EXDATE;TZID=Europe/Rome:20260316T093000', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:2', 'SUMMARY:Fiera', 'DTSTART;VALUE=DATE:20260410', 'DTEND;VALUE=DATE:20260413', 'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  await shot('ics-viewer.png', {
    width: 1280,
    dark: false,
    path: '/ics-viewer/',
    setup: async (page) => {
      // la data «a partire dal» nasce da oggi: la si fissa perché lo screenshot sia sempre uguale
      await page.clock.setFixedTime(new Date('2026-03-01T10:00:00Z'));
      await page.getByTestId('icw-read').click();
      await page.getByTestId('icw-error').waitFor();
      await page.fill('#icw-text', ics);
      await page.getByTestId('icw-read').click();
      await expectValue(page, '[data-testid=icw-summary]', 'Eventi mostrati: 2 di 2', 'conteggio eventi');
      await page.fill('#icw-search', 'fiera');
      await expectValue(page, '[data-testid=icw-summary]', 'Eventi mostrati: 1 di 2', 'ricerca');
      await page.fill('#icw-search', '');
      await page.selectOption('#icw-zone', 'utc');
      await page.waitForFunction(() => document.querySelector('[data-testid=icw-table]')?.textContent.includes('08:30 (UTC)'), null, { timeout: 5000 });
      await page.selectOption('#icw-zone', 'original');
      await page.getByRole('button', { name: 'Dettagli: Riunione di progetto', exact: true }).click();
      await expectValue(page, '[data-testid=icw-repeat]', 'Ogni settimana, di lunedì, per 10 volte', 'ricorrenza in parole');
      await page.waitForSelector('[data-testid=icw-next] li');
      // 10 ripetizioni meno una data esclusa
      need((await page.locator('[data-testid=icw-next] li').count()) === 9, 'attese 9 date successive');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('icw-csv').click()]);
      need(dl.suggestedFilename() === 'Lavoro.csv', 'nome CSV: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const csv = Buffer.concat(chunks).toString('utf8');
      need(csv.includes('2026-04-10;2026-04-12;;sì;Fiera'), 'riga dell\'evento di tutto il giorno nel CSV: ' + csv);
    },
  });
}
