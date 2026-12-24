// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di json-flatten.
export default async function ({ shot, expectValue }) {
  await shot('json-flatten.png', {
    width: 1280,
    dark: false,
    path: '/json-flatten/',
    setup: async (page) => {
      const output = async () => {
        await page.waitForTimeout(200);
        return JSON.stringify(JSON.parse(await page.getByTestId('jfl-output').innerText()));
      };
      await page.fill('#jfl-input', '{"a":1,"a.b":2}');
      await page.getByRole('button', { name: 'Ricostruisci', exact: true }).click();
      await page.waitForSelector('[data-testid=jfl-error]');
      await page.getByRole('button', { name: 'Appiattisci', exact: true }).click();
      await page.getByTestId('jfl-example').click();
      await expectValue(page, '[data-testid=jfl-count]', '5 percorsi', 'conteggio');
      const expected = JSON.stringify({ 'user.name': 'Ada', 'user.roles[0]': 'admin', 'user.roles[1]': 'editor', 'app\\.version': '2.1', tags: [] });
      const got = await output();
      if (got !== expected) throw new Error('appiattito: ' + got);
    },
  });
}
