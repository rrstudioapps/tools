// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di json-repair.
export default async function ({ shot, expectValue }) {
  await shot('json-repair.png', {
    width: 1280,
    dark: false,
    path: '/json-repair/',
    setup: async (page) => {
      await page.fill('#jrp-input', '[1, 2,]');
      await expectValue(page, '[data-testid=jrp-output]', '[\n  1,\n  2\n]', 'virgola finale');
      await expectValue(page, '[data-testid=jrp-summary]', 'Fatta 1 riparazione.', 'riepilogo');
      await page.fill('#jrp-input', 'ciao');
      await page.waitForSelector('[data-testid=jrp-error]');
      await page.getByTestId('jrp-sample').click();
      await page.waitForSelector('[data-testid=jrp-fixes] li');
      const output = JSON.parse(await page.inputValue('#jrp-output'));
      if (output.name !== 'Ada Lovelace' || output.active !== true || output.note !== null || output.tags.length !== 2 || output.address.city !== 'London')
        throw new Error('esempio riparato male: ' + JSON.stringify(output));
    },
  });
}
