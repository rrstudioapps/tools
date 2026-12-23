// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di user-agent-parser.
export default async function ({ shot, expectValue }) {
  await shot('user-agent-parser.png', {
    width: 1280,
    dark: false,
    path: '/user-agent-parser/',
    setup: async (page) => {
      const uas = [
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1',
        'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        'Mozilla/5.0 (X11; Linux x86_64; rv:109.0) Gecko/20100101 Firefox/115.0',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      ];
      await page.fill('#uap-input', uas[1]);
      await expectValue(page, '[data-testid=uap-browser]', 'Safari 17.2', 'browser singolo');
      await expectValue(page, '[data-testid=uap-os]', 'iOS 17.2', 'sistema singolo');
      await expectValue(page, '[data-testid=uap-device]', 'Telefono', 'dispositivo singolo');
      await page.fill('#uap-input', uas.join('\n'));
      await page.waitForSelector('[data-testid=uap-table]');
      await expectValue(page, '[data-testid=uap-summary]', 'Righe analizzate: 5 (bot: 1).', 'riepilogo');
      const counts = await page.getByTestId('uap-counts').innerText();
      if (!/Chrome\s+2/.test(counts)) throw new Error('conteggio Chrome errato: ' + counts);
      await page.waitForTimeout(200);
    },
  });
}
