// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di nginx-config-generator.
export default async function ({ shot, expectValue, must }) {
  await shot('nginx-config-generator.png', {
    width: 1280,
    dark: false,
    path: '/nginx-config-generator/',
    setup: async (page) => {
      await page.selectOption('#ngx-preset', 'proxy');
      await page.fill('#ngx-domains', 'app.example.com');
      await page.fill('#ngx-upstream', '127.0.0.1:3000');
      await page.waitForSelector('[data-testid=ngx-error]');
      await page.fill('#ngx-upstream', 'http://127.0.0.1:3000');
      await page.getByTestId('ngx-websocket').check();
      await page.getByTestId('ngx-https').check();
      await page.waitForFunction(() => document.querySelector('[data-testid=ngx-config]')?.textContent?.includes('ssl_certificate'));
      const conf = await page.getByTestId('ngx-config').innerText();
      must(conf.includes('proxy_pass http://127.0.0.1:3000;') && conf.includes('return 301 https://$host$request_uri;'), 'configurazione errata: ' + conf);
      await expectValue(page, '#ngx-upstream', 'http://127.0.0.1:3000', 'indirizzo');
    },
  });
}
