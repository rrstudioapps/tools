// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export default async function ({ shot, expectValue, must }) {
  await shot('scoreboard.png', {
    width: 1280,
    dark: false,
    path: '/scoreboard/',
    setup: async (page) => {
      await page.selectOption('#scb-players', '3');
      await page.waitForSelector('[data-testid=scb-name-2]');
      await page.fill('[data-testid=scb-name-0]', 'Anna');
      await page.fill('[data-testid=scb-name-1]', 'Bruno');
      await page.fill('[data-testid=scb-name-2]', 'Carla');
      await page.fill('#scb-target', '100');
      await page.getByRole('button', { name: 'A turni', exact: true }).click();
      const round = async (values, scores) => {
        for (let i = 0; i < values.length; i++) await page.fill(`[data-testid=scb-round-${i}]`, values[i]);
        await page.getByTestId('scb-round-add').click();
        for (let i = 0; i < scores.length; i++) await expectValue(page, `[data-testid=scb-score-${i}]`, scores[i], `punti ${i}`);
      };
      await round(['40', '25', '-5'], ['40', '25', '-5']);
      await round(['70', '10', '30'], ['110', '35', '25']);
      await expectValue(page, '[data-testid=scb-winner]', 'Anna vince la partita.', 'vincitore');
      must(await page.getByTestId('scb-round-add').isDisabled(), 'a partita vinta non si aggiungono turni');
      await page.getByTestId('scb-undo').click();
      await expectValue(page, '[data-testid=scb-score-0]', '40', 'annulla');
      // lasciando la pagina dall'interno del sito viene chiesta conferma
      let asked = '';
      page.once('dialog', (d) => {
        asked = d.type();
        void d.dismiss();
      });
      await page.locator('app-header a[href="/"]').first().click();
      await page.waitForTimeout(300);
      must(asked === 'confirm', 'la richiesta di conferma compare');
      must(/^\/scoreboard\/?$/.test(new URL(page.url()).pathname), 'con punti segnati non si lascia la pagina senza conferma');
      await round(['35', '15', '20'], ['75', '40', '15']);
    },
  });
}
