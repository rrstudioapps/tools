// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di firewall-rules-generator.
export default async function ({ shot }) {
  await shot('firewall-rules-generator.png', {
    width: 1280,
    dark: false,
    path: '/firewall-rules-generator/',
    setup: async (page) => {
      const has = async (needle) => {
        await page.waitForFunction(`(document.querySelector('[data-testid=fwr-output]')?.textContent ?? '').includes(${JSON.stringify(needle)})`, null, { timeout: 5000 }).catch(() => {});
        const t = await page.getByTestId('fwr-output').textContent();
        if (!t.includes(needle)) throw new Error('nel file manca «' + needle + '»: ' + t.slice(0, 600));
      };
      await has('ufw limit in proto tcp from any to any port 22');
      await page.getByTestId('fwr-add').click();
      await page.fill('#fwr-ports-1', '5432');
      await page.fill('#fwr-address-1', '10.0.0.0/8');
      await page.fill('#fwr-comment-1', 'database');
      await has("ufw allow in proto tcp from 10.0.0.0/8 to any port 5432 comment 'database'");
      await page.getByRole('button', { name: 'nftables', exact: true }).click();
      await has('ip saddr 10.0.0.0/8 tcp dport 5432 accept comment "database"');
      await has('policy drop;');
    },
  });
}
