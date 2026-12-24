// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di har-analyzer.
export default async function ({ shot, expectValue, must }) {
  await shot('har-analyzer.png', {
    width: 1280,
    dark: false,
    path: '/har-analyzer/',
    setup: async (page) => {
      const entry = (at, url, status, mimeType, size, time) => ({
        startedDateTime: new Date(Date.UTC(2026, 0, 1, 10, 0, 0, at)).toISOString(),
        time,
        request: { method: 'GET', url, headers: [{ name: 'Cookie', value: 'sessione=segreta' }], queryString: [], cookies: [] },
        response: { status, statusText: '', headers: [], cookies: [], content: { size: size * 3, mimeType }, _transferSize: size },
        timings: { blocked: 2, dns: 8, connect: 20, ssl: 12, send: 1, wait: time - 41, receive: 10 },
      });
      const entries = [
        entry(0, 'https://example.com/', 200, 'text/html', 14000, 180),
        entry(190, 'https://example.com/app.js', 200, 'application/javascript', 180000, 320),
        entry(200, 'https://example.com/style.css', 200, 'text/css', 22000, 140),
        entry(260, 'https://cdn.example.net/logo.png', 200, 'image/png', 48000, 210),
        entry(520, 'https://api.example.com/v1/items?token=abc', 500, 'application/json', 600, 480),
      ];
      const buffer = Buffer.from(JSON.stringify({ log: { version: '1.2', creator: { name: 'prova', version: '1' }, entries } }));
      await page.setInputFiles('app-file-drop input[type=file]', { name: 'esempio.har', mimeType: 'application/json', buffer });
      await expectValue(page, '[data-testid=har-count]', '5');
      await expectValue(page, '[data-testid=har-errors]', '1');
      await expectValue(page, '[data-testid=har-duration]', '1 s');
      await expectValue(page, '[data-testid=har-transferred]', '264,6 kB');
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('har-download').click()]);
      must(download.suggestedFilename() === 'esempio-ripulito.har', 'nome del file ripulito: ' + download.suggestedFilename());
      await page.waitForSelector('[data-testid=har-removed]');
      await page.locator('[data-testid=har-row] button').last().click();
      await page.waitForSelector('[data-testid=har-detail]');
    },
  });
}
