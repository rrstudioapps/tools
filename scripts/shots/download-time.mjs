// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di download-time.
export default async function ({ shot, expectValue }) {
  await shot('download-time.png', {
    width: 1280,
    dark: false,
    path: '/download-time/',
    setup: async (page) => {
      await page.fill('#dlt-size', '1');
      await page.fill('#dlt-overhead', '0');
      // 8 miliardi di bit a 100 Mbit/s: 80 secondi
      await expectValue(page, '[data-testid=dlt-time]', '1 min 20 s', 'tempo con 1 GB');
      await expectValue(page, '[data-testid=dlt-time-ftth1]', '8 s', 'tempo con 1 Gbit/s');
      await page.fill('#dlt-speed', '0');
      await page.waitForSelector('[data-testid=dlt-speed-error]');
      await page.fill('#dlt-speed', '12,5');
      await page.selectOption('#dlt-speed-unit', 'MB/s');
      await expectValue(page, '[data-testid=dlt-time]', '1 min 20 s', 'tempo con 12,5 MB/s');
      await page.fill('#dlt-size', '4');
      await page.selectOption('#dlt-size-unit', 'GiB');
      // 4 GiB = 4294967296 byte, 343,6 s
      await expectValue(page, '[data-testid=dlt-time]', '5 min 44 s', 'tempo con 4 GiB');
      await page.waitForTimeout(200);
    },
  });
}
