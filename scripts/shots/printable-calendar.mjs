// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di printable-calendar.
export default async function ({ shot, must }) {
  await shot('printable-calendar.png', {
    width: 1280,
    dark: false,
    path: '/printable-calendar/',
    setup: async (page) => {
      await page.fill('#pcl-year', '1500');
      await page.waitForSelector('[data-testid=pcl-year-error]');
      // anno e mese fissi: quelli correnti cambierebbero lo screenshot
      await page.fill('#pcl-year', '2026');
      await page.selectOption('#pcl-month', '4');
      await page.fill('#pcl-events', '31/4 x');
      await page.waitForSelector('[data-testid=pcl-event-errors]');
      const error = await page.getByTestId('pcl-event-errors').innerText();
      must(error.includes('Riga 1: data inesistente.'), 'errore inatteso: ' + error);
      await page.fill('#pcl-events', '25/04 Gita fuori porta\n2026-04-10 Dentista');
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=pcl-list] li').length === 5, null, { timeout: 5000 });
      const items = (await page.locator('[data-testid=pcl-list] li').allTextContents()).map((s) => s.trim());
      const expected = ['05/04 Pasqua', "06/04 Lunedì dell'Angelo", '10/04 Dentista', '25/04 Festa della Liberazione', '25/04 Gita fuori porta'];
      must(items.join('|') === expected.join('|'), 'elenco inatteso: ' + items.join('|'));
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pcl-download').click()]);
      must(download.suggestedFilename() === 'calendario-2026-04.pdf', 'nome del file inatteso: ' + download.suggestedFilename());
      await page.waitForTimeout(200);
    },
  });
}
