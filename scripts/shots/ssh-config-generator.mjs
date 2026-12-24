// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di ssh-config-generator.
export default async function ({ shot, expectValue, must }) {
  await shot('ssh-config-generator.png', {
    width: 1280,
    dark: false,
    path: '/ssh-config-generator/',
    setup: async (page) => {
      await page.fill(
        '#shc-source',
        'Host bastion\n  HostName bastion.example.com\n  User admin\n\nHost db\n  HostName 10.0.0.5\n  ProxyJump bastion\n  LocalForward 5432 localhost:5432\n',
      );
      await page.getByTestId('shc-read').click();
      await expectValue(page, '[data-testid=shc-read-status]', '2 blocchi letti.', 'esito della lettura');
      await page.getByTestId('shc-tab-1').click();
      await expectValue(page, '#shc-jump', 'bastion', 'salto');
      await page.fill('#shc-port', '99999');
      await page.waitForSelector('[data-testid=shc-error]');
      await page.fill('#shc-port', '2222');
      await page.fill('#shc-alive', '60');
      await page.waitForSelector('[data-testid=shc-ok]');
      const out = await page.getByTestId('shc-output').innerText();
      must(out.includes('    Port 2222') && out.includes('    LocalForward 5432 localhost:5432'), 'file errato: ' + out);
      must(out.includes('Host *\n    ServerAliveInterval 60'), 'impostazioni comuni mancanti: ' + out);
    },
  });
}
