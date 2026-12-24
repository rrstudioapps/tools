// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di shift-planner.
export default async function ({ shot, expectValue }) {
  await shot('shift-planner.png', {
    width: 1280,
    dark: false,
    path: '/shift-planner/',
    setup: async (page) => {
      await page.fill('#shp-people', 'Anna\nMarco');
      await page.fill('#shp-date', '2026-03-02');
      await page.fill('#shp-rest', '11');
      await page.fill('#shp-pattern', 'M M P P N N - -');
      await page.getByTestId('shp-rotate').click();
      // turni da 8 ore con 30 minuti di pausa: sei per Anna, cinque per Marco
      await expectValue(page, '[data-testid=shp-total-0]', '45:00', 'ore di Anna');
      await expectValue(page, '[data-testid=shp-total-1]', '37:30', 'ore di Marco');
      // mattina subito dopo la notte: riposo zero
      await page.fill('[data-testid=shp-cell-0-6]', 'M');
      await expectValue(page, '[data-testid=shp-total-0]', '52:30', 'ore di Anna dopo la modifica');
      await expectValue(page, '[data-testid=shp-warnings] li', 'Anna: solo 0:00 ore di riposo fra il turno di sab 07/03 e quello di dom 08/03.', 'avviso di riposo');
      await page.waitForTimeout(200);
    },
  });
}
