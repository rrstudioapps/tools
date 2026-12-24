// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di video-bitrate-calculator.
export default async function ({ shot, expectValue }) {
  await shot('video-bitrate-calculator.png', {
    width: 1280,
    dark: false,
    path: '/video-bitrate-calculator/',
    setup: async (page) => {
      // 5000 + 128 kbps per un'ora, più il 2%
      await expectValue(page, '[data-testid=vbr-result]', '2,35 GB');
      await page.getByRole('button', { name: 'Bitrate', exact: true }).click();
      await expectValue(page, '[data-testid=vbr-result]', '1.471 kbps');
      await page.fill('#vbr-h', '0');
      await page.waitForSelector('[data-testid=vbr-error]');
      await page.fill('#vbr-h', '1');
      await page.getByRole('button', { name: '4,7 GB', exact: true }).click();
      await expectValue(page, '[data-testid=vbr-result]', '10.111 kbps');
    },
  });
}
