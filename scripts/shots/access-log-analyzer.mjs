// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di access-log-analyzer.
export default async function ({ shot, expectValue }) {
  await shot('access-log-analyzer.png', {
    width: 1280,
    dark: false,
    path: '/access-log-analyzer/',
    setup: async (page) => {
      const ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
      const bot = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
      const line = (ip, p, st, b, agent, h, m = 'GET') => `${ip} - - [10/Oct/2026:${h}:55:36 +0200] "${m} ${p} HTTP/1.1" ${st} ${b} "-" "${agent}"`;
      const log = [
        line('198.51.100.1', '/', 200, 100, ua, '13'),
        line('198.51.100.1', '/about?x=1', 200, 50, ua, '14'),
        line('198.51.100.2', '/about?x=2', 404, 20, bot, '14'),
        line('198.51.100.2', '/form', 500, 0, 'curl/8.4.0', '23', 'POST'),
        '198.51.100.3 - - [10/Oct/2026:03:00:00 +0200] "GET /old HTTP/1.1" 301 5',
        'riga rotta',
      ].join('\n');
      await page.fill('#alg-in', log);
      await page.getByTestId('alg-run').click();
      await expectValue(page, '[data-testid=alg-total]', '5', 'richieste totali');
      await expectValue(page, '[data-testid=alg-unique-ips]', '3', 'IP unici');
      await expectValue(page, '[data-testid=alg-invalid]', '1', 'righe non valide');
      await expectValue(page, '[data-testid=alg-bots]', '1', 'richieste di bot');
      await expectValue(page, '[data-testid=alg-bytes]', '175 B', 'byte');
      const agents = await page.getByTestId('alg-agents').innerText();
      if (!/Googlebot/.test(agents) || !/Chrome/.test(agents)) throw new Error('user-agent non riconosciuti: ' + agents);
      await page.fill('#alg-status', '4xx,5xx');
      await page.getByTestId('alg-run').click();
      await expectValue(page, '[data-testid=alg-total]', '2', 'richieste con filtro 4xx,5xx');
      await page.fill('#alg-status', '');
      await page.getByTestId('alg-run').click();
      await expectValue(page, '[data-testid=alg-total]', '5', 'richieste senza filtro');
      await page.waitForTimeout(200);
    },
  });
}
