// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di json-schema-validator.
export default async function ({ shot, expectValue }) {
  await shot('json-schema-validator.png', {
    width: 1280,
    dark: false,
    path: '/json-schema-validator/',
    setup: async (page) => {
      const verdict = '[data-testid=jsv-verdict]';
      await page.fill('#jsv-schema', '{"type":"integer"}');
      await page.fill('#jsv-data', '3');
      await page.getByTestId('jsv-run').click();
      await expectValue(page, verdict, 'Valido: il documento rispetta lo schema.', 'documento valido');
      await page.fill('#jsv-data', '{');
      await page.getByTestId('jsv-run').click();
      await page.waitForSelector('[data-testid=jsv-problem]');
      // esempio: email senza @, età sotto il minimo, etichette ripetute
      await page.getByTestId('jsv-sample').click();
      await page.getByTestId('jsv-run').click();
      await expectValue(page, verdict, 'Non valido: 3 errori.', 'esempio');
    },
  });
}
