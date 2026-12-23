// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di ascii-art-text.
export default async function ({ shot, expectValue }) {
  await shot('ascii-art-text.png', {
    width: 1280,
    dark: false,
    path: '/ascii-art-text/',
    setup: async (page) => {
      const art = () => page.getByTestId('aart-result').evaluate((el) => el.textContent);
      // stile piccolo: «HI» è alto 3 righe e largo 7 colonne
      await page.getByRole('button', { name: 'Piccolo', exact: true }).click();
      await page.fill('#aart-fill', '#');
      await page.fill('#aart-text', 'hi');
      await expectValue(page, '[data-testid=aart-size]', '7 colonne × 3 righe', 'dimensioni di «HI» piccolo');
      if ((await art()).split('\n')[0] !== '# # ###') throw new Error('prima riga inattesa: ' + (await art()));
      // caratteri non supportati segnalati
      await page.fill('#aart-text', 'hi@€');
      await page.waitForSelector('[data-testid=aart-unsupported]');
      const unsup = await page.getByTestId('aart-unsupported').innerText();
      if (!unsup.includes('@') || !unsup.includes('€')) throw new Error('caratteri non segnalati: ' + unsup);
      // stile a blocchi con riempimento pieno
      await page.getByRole('button', { name: 'Blocchi', exact: true }).click();
      await page.fill('#aart-fill', '█');
      await page.fill('#aart-text', 'Ciao!');
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=aart-unsupported]').length === 0);
      await expectValue(page, '[data-testid=aart-size]', '46 colonne × 5 righe', 'dimensioni di «CIAO!» a blocchi');
      const first = (await art()).split('\n')[0];
      if (!first.includes('█')) throw new Error('riempimento non applicato: ' + first);
      // scarica il .txt
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('aart-txt').click()]);
      if (dl.suggestedFilename() !== 'ascii-art.txt') throw new Error('nome file inatteso: ' + dl.suggestedFilename());
      await page.waitForTimeout(200);
    },
  });
}
