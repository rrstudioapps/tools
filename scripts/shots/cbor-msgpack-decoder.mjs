// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di cbor-msgpack-decoder.
export default async function ({ shot, expectValue }) {
  await shot('cbor-msgpack-decoder.png', {
    width: 1280,
    dark: false,
    path: '/cbor-msgpack-decoder/',
    setup: async (page) => {
      // codifica: il primo esempio dell'appendice A di RFC 8949 con una mappa
      await page.getByRole('button', { name: 'Codifica da JSON', exact: true }).click();
      await page.fill('#cbm-json', '{"a":1,"b":[2,3]}');
      await expectValue(page, '[data-testid=cbm-hex]', 'a26161016162820203', 'codifica CBOR');
      await page.getByRole('button', { name: 'Decodifica', exact: true }).click();
      await page.fill('#cbm-in', 'c1');
      await page.waitForSelector('[data-testid=cbm-error]');
      await page.getByTestId('cbm-example').click();
      await expectValue(page, '[data-testid=cbm-diag]', '{"name": "Ada", "key": h\'01020304\', "when": 1(1363896240)}', 'diagnostica');
    },
  });
}
