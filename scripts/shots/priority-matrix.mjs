// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di priority-matrix.
export default async function ({ shot, expectValue }) {
  await shot('priority-matrix.png', {
    width: 1280,
    dark: false,
    path: '/priority-matrix/',
    setup: async (page) => {
      await page.getByRole('button', { name: 'RICE', exact: true }).click();
      await page.getByTestId('prm-example').click();
      // 300×3×1/1 = 900, 500×2×0,8/2 = 400 (vettore della formula), 1000×0,5×0,8/1 = 400, 2000×1×0,5/4 = 250
      await expectValue(page, '[data-testid=prm-ranking] li:first-child .score', '900', 'primo punteggio');
      await expectValue(page, '[data-testid=prm-ranking] li:last-child .score', '250', 'ultimo punteggio');
      await page.getByRole('button', { name: 'Eisenhower', exact: true }).click();
      await page.getByTestId('prm-example').click();
      await page.fill('#prm-new', 'Chiamare il fornitore');
      await page.selectOption('#prm-target', '4');
      await page.getByTestId('prm-add').click();
      await expectValue(page, '[data-testid=prm-q4] li .title', 'Chiamare il fornitore', 'voce aggiunta');
      await page.selectOption('[data-testid=prm-move-5]', '1');
      await expectValue(page, '[data-testid=prm-q1] li:nth-child(2) .title', 'Chiamare il fornitore', 'voce spostata');
    },
  });
}
