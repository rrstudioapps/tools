// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di speed-distance-time.
export default async function ({ shot, expectValue }) {
  await shot('speed-distance-time.png', {
    width: 1280,
    dark: false,
    path: '/speed-distance-time/',
    setup: async (page) => {
      const mode = (name) => page.getByRole('button', { name, exact: true }).click();
      // 150 km a 90 km/h = 1 h 40 min
      await expectValue(page, '[data-testid=sdt-out-time]', '1:40:00');
      // 150 km in 1 h 30 min = 100 km/h
      await mode('Velocità');
      await expectValue(page, '[data-testid=sdt-out-speed-kmh]', '100 km/h');
      // tappe: 100 km a 100 e 100 km a 50, 15 minuti di sosta, partenza alle 8
      await mode('Tappe');
      await page.fill('#sdt-departure', '08:00');
      await expectValue(page, '[data-testid=sdt-out-total]', '3:15:00');
      await expectValue(page, '[data-testid=sdt-out-avg-moving]', '66,67 km/h');
      await expectValue(page, '[data-testid=sdt-out-avg-overall]', '61,54 km/h');
      await expectValue(page, '[data-testid=sdt-out-arrival]', '11:15');
    },
  });
}
