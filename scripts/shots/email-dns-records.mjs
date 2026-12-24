// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('email-dns-records.png', {
    width: 1280,
    dark: false,
    path: '/email-dns-records/',
    setup: async (page) => {
      await page.fill('#edr-ip4', '192.0.2.10');
      await page.fill('#edr-include', '_spf.example.org');
      await expectValue(page, '[data-testid=edr-value]', 'v=spf1 mx ip4:192.0.2.10 include:_spf.example.org ~all', 'record SPF');
      await expectValue(page, '[data-testid=edr-lookups]', 'Ricerche DNS dirette: 2 su 10.', 'ricerche DNS');
      await page.getByRole('button', { name: 'DMARC', exact: true }).click();
      await page.fill('#edr-rua', 'dmarc@example.com');
      await expectValue(page, '[data-testid=edr-name]', '_dmarc.example.com', 'nome DMARC');
      await expectValue(page, '[data-testid=edr-value]', 'v=DMARC1; p=none; rua=mailto:dmarc@example.com', 'record DMARC');
      await page.getByRole('button', { name: 'SPF', exact: true }).click();
      await expectValue(page, '[data-testid=edr-name]', 'example.com', 'nome SPF');
    },
  });
}
