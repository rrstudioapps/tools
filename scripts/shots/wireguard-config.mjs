// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di wireguard-config. Le chiavi sono finte e fisse (32 byte tutti uguali).
export default async function ({ shot, expectValue }) {
  await shot('wireguard-config.png', {
    width: 1280,
    dark: false,
    path: '/wireguard-config/',
    setup: async (page) => {
      await page.fill('#wgc-endpoint', 'vpn.example.com');
      await page.fill('#wgc-dns', '10.8.0.1');
      await page.fill('#wgc-name-0', 'Telefono');
      await page.fill('#wgc-server-priv', 'AQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQE=');
      await page.fill('#wgc-priv-0', 'AwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwM=');
      await page.fill('#wgc-pskv-0', 'BQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQU=');
      // le chiavi pubbliche si ricavano da quelle private (valori di «wg pubkey»)
      await expectValue(page, '#wgc-server-pub', 'pOCSkrZRwni5dyxWn1+puxPZBrRqtoyd+dwrRAn4ogk=', 'pubblica del server');
      await expectValue(page, '#wgc-pub-0', 'Xf7dO2vUf2+ijuFdlp1bsOpTd01Ii9r53xxuASSz7yI=', 'pubblica del client');
      await expectValue(page, '[data-testid=wgc-ready]', 'File pronti: 2.', 'file pronti');
      await page.selectOption('#wgc-file', '1');
      await page.waitForSelector('[data-testid=wgc-qr]');
      const out = await page.getByTestId('wgc-output').innerText();
      for (const needle of ['Address = 10.8.0.2/32', 'Endpoint = vpn.example.com:51820', 'DNS = 10.8.0.1']) {
        if (!out.includes(needle)) throw new Error('nel file manca «' + needle + '»: ' + out);
      }
    },
  });
}
