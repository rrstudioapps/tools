// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Calendario festività e ponti: pagina dell'anno in corso (l'anno non è scritto a mano), in italiano e in inglese,
// con controllo di titolo, righe delle festività, ponti e totale dei giorni lavorativi.
const year = new Date().getUTCFullYear();

export default async function ({ shot, must }) {
  for (const [name, path, h1] of [
    ['ponti-e-festivita.png', `/ponti-e-festivita/${year}/`, `Ponti e festività ${year}`],
    ['ponti-e-festivita-en.png', `/en/ponti-e-festivita/${year}/`, `Italian holidays and bridge days ${year}`],
  ]) {
    await shot(name, {
      width: 1280,
      dark: false,
      path,
      setup: async (page) => {
        must((await page.getByTestId('pf-h1').innerText()) === h1, `titolo della pagina: atteso «${h1}»`);
        const rows = await page.locator('[data-testid=pf-holidays] tbody tr').count();
        must(rows === (year >= 2026 ? 13 : 12), `righe delle festività: ${rows}`);
        must((await page.locator('[data-testid=pf-best] li').count()) > 0, 'nessun ponte in classifica');
        must(/^\d+$/.test((await page.getByTestId('pf-workdays-total').innerText()).trim()), 'totale dei giorni lavorativi mancante');
        const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pf-ics').click()]);
        must(download.suggestedFilename() === `festivita-italia-${year}.ics`, 'nome del file .ics');
      },
    });
  }
}
