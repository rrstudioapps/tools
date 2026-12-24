// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di triangle-solver.
export default async function ({ shot, expectValue }) {
  await shot('triangle-solver.png', {
    width: 1280,
    dark: false,
    path: '/triangle-solver/',
    setup: async (page) => {
      await expectValue(page, '[data-testid=tri-0-area]', '6', 'area di 3-4-5');
      await expectValue(page, '[data-testid=tri-0-ang-C]', '90°', 'angolo retto');
      await page.fill('#tri-v3', '10');
      await page.waitForSelector('[data-testid=tri-error]');
      // due lati e un angolo opposto: due soluzioni (a = 6, b = 10, A = 30°)
      await page.getByTestId('tri-kind').selectOption('ssa');
      await expectValue(page, '[data-testid=tri-0-ang-B]', '56,4427°', 'B della prima soluzione');
      await expectValue(page, '[data-testid=tri-1-ang-B]', '123,5573°', 'B della seconda soluzione');
      await expectValue(page, '[data-testid=tri-0-c]', '11,976879', 'c della prima soluzione');
      await expectValue(page, '[data-testid=tri-1-c]', '5,343629', 'c della seconda soluzione');
    },
  });
}
