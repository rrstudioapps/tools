// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di json-patch-apply.
export default async function ({ shot, expectValue }) {
  await shot('json-patch-apply.png', {
    width: 1280,
    dark: false,
    path: '/json-patch-apply/',
    setup: async (page) => {
      const output = async () => JSON.parse(await page.getByTestId('jpa-output').innerText());
      const same = async (expected, what) => {
        await page.waitForTimeout(200);
        const got = JSON.stringify(await output());
        if (got !== JSON.stringify(expected)) throw new Error(what + ': ' + got);
      };
      await page.fill('#jpa-doc', '{"a":1}');
      await page.fill('#jpa-second', '[{"op":"remove","path":"/b"}]');
      await expectValue(page, '[data-testid=jpa-error]', 'Operazione 1: il percorso «/b» non esiste.', 'percorso mancante');
      // generazione
      await page.getByRole('button', { name: 'Genera', exact: true }).click();
      await page.fill('#jpa-second', '{"a":2}');
      await same([{ op: 'replace', path: '/a', value: 2 }], 'patch generata');
      await expectValue(page, '[data-testid=jpa-ops]', '1 operazione', 'conteggio');
      // esempio applicato
      await page.getByRole('button', { name: 'Applica', exact: true }).click();
      await page.getByTestId('jpa-example').click();
      await same({ name: 'Grace', tags: ['a', 'b', 'c'] }, 'documento risultante');
    },
  });
}
