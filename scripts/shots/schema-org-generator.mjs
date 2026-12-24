// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di schema-org-generator.
export default async function ({ shot, must }) {
  await shot('schema-org-generator.png', {
    width: 1280,
    dark: false,
    path: '/schema-org-generator/',
    setup: async (page) => {
      await page.selectOption('#sog-type', 'Product');
      await page.fill('#sog-f-name', 'Tazza in ceramica');
      await page.waitForSelector('[data-testid=sog-errors]');
      await page.fill('#sog-f-brand', 'Bottega di prova');
      await page.fill('#sog-f-price', '14,50');
      await page.fill('#sog-f-currency', 'eur');
      await page.selectOption('#sog-f-availability', 'InStock');
      await page.waitForSelector('[data-testid=sog-ok]');
      const out = await page.getByTestId('sog-output').innerText();
      for (const needle of ['"@type": "Product"', '"price": "14.50"', '"priceCurrency": "EUR"', '"availability": "https://schema.org/InStock"']) {
        must(out.includes(needle), 'nel codice manca ' + needle);
      }
    },
  });
}
