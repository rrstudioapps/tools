// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di openssl-command-builder.
export default async function ({ shot, expectValue, must }) {
  await shot('openssl-command-builder.png', {
    width: 1280,
    dark: false,
    path: '/openssl-command-builder/',
    setup: async (page) => {
      await page.selectOption('#osc-task', 'csr');
      await page.fill('#osc-cn', 'shop.example.com');
      await page.fill('#osc-san', 'shop.example.com\nwww.shop.example.com');
      await page.fill('#osc-org', 'Rossi & C');
      await page.fill('#osc-country', 'ITA');
      await page.waitForSelector('[data-testid=osc-error]');
      await page.fill('#osc-country', 'IT');
      await expectValue(
        page,
        '[data-testid=osc-command-0]',
        "openssl req -newkey rsa:3072 -nodes -keyout key.pem -subj '/C=IT/O=Rossi & C/CN=shop.example.com' -addext subjectAltName=DNS:shop.example.com,DNS:www.shop.example.com -addext extendedKeyUsage=serverAuth -out request.csr",
        'comando CSR',
      );
      const check = await page.getByTestId('osc-command-2').innerText();
      must(check === 'openssl req -in request.csr -noout -text -verify', 'controllo errato: ' + check);
    },
  });
}
