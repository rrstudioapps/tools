// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di printable-paper.
export default async function ({ shot, expectValue, must }) {
  await shot('printable-paper.png', {
    width: 1280,
    dark: false,
    path: '/printable-paper/',
    setup: async (page) => {
      const paths = () => page.locator('[data-testid=ppp-preview] path').count();
      await expectValue(page, '[data-testid=ppp-size]', 'Pagina 210 × 297 mm. Stampa al 100% (dimensioni effettive) per avere le misure esatte.', 'misura A4');
      await page.selectOption('#ppp-type', 'dots');
      await page.fill('#ppp-spacing', '50');
      await page.waitForSelector('[data-testid=ppp-error]');
      must(await page.getByTestId('ppp-download').isDisabled(), 'con il passo non valido si può scaricare');
      await page.fill('#ppp-spacing', '5');
      await page.selectOption('#ppp-type', 'cornell');
      await page.selectOption('#ppp-color', 'blue');
      await page.fill('#ppp-margin', '12,5');
      await page.fill('#ppp-pages', '3');
      await page.waitForSelector('[data-testid=ppp-error]', { state: 'detached' });
      must((await paths()) === 2, 'Cornell: attesi due gruppi di linee');
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('ppp-download').click()]);
      must(download.suggestedFilename() === 'cornell.pdf', 'nome del file inatteso: ' + download.suggestedFilename());
      await page.waitForTimeout(200);
    },
  });
}
