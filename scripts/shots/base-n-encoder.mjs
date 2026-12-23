// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di base-n-encoder.
export default async function ({ shot, expectValue }) {
  await shot('base-n-encoder.png', {
    width: 1280,
    dark: false,
    path: '/base-n-encoder/',
    setup: async (page) => {
      await page.selectOption('#bne-variant', 'base32');
      await page.fill('#bne-input', 'foobar');
      await expectValue(page, '[data-testid=bne-output]', 'MZXW6YTBOI======', 'Base32 di foobar');
      await page.selectOption('#bne-variant', 'base58');
      await page.fill('#bne-input', 'Hello World!');
      await expectValue(page, '[data-testid=bne-output]', '2NEpo7TZRRrLZSi2U', 'Base58 di Hello World!');
      await page.getByRole('button', { name: 'Decodifica', exact: true }).click();
      await page.fill('#bne-input', '12O4');
      await page.waitForSelector('[data-testid=bne-error]');
      const err = await page.getByTestId('bne-error').innerText();
      if (!/posizione 3/.test(err) || !/O/.test(err)) throw new Error('errore Base58 inatteso: ' + err);
      await page.fill('#bne-input', '2NEpo7TZRRrLZSi2U');
      await expectValue(page, '[data-testid=bne-output]', 'Hello World!', 'decodifica Base58');
      await page.waitForTimeout(200);
    },
  });
}
