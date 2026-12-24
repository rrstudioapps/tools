// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di jwk-pem-converter.
export default async function ({ shot, expectValue }) {
  await shot('jwk-pem-converter.png', {
    width: 1280,
    dark: false,
    path: '/jwk-pem-converter/',
    setup: async (page) => {
      await page.fill('#jwp-in', '{"kty":"oct","k":"AAAA"}');
      await page.waitForSelector('[data-testid=jwp-key-0] .tool-error');
      // chiave pubblica Ed25519 della RFC 8037, con la sua impronta
      await page.fill('#jwp-in', '{\n  "kty": "OKP",\n  "crv": "Ed25519",\n  "x": "11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo"\n}');
      await expectValue(page, '[data-testid=jwp-type-0]', 'Ed25519 · pubblica', 'tipo');
      await expectValue(page, '[data-testid=jwp-thumb-0]', 'kPrK_qmxVWaYVA9wwBF6Iuo3vVzz7TxHCTwXBygrS4k', 'impronta');
      const pem = await page.getByTestId('jwp-public-0').innerText();
      if (!pem.includes('-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEA11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=')) throw new Error('PEM inatteso: ' + pem);
      await page.waitForTimeout(200);
    },
  });
}
