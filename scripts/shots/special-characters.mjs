// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di special-characters.
export default async function ({ shot, expectValue }) {
  await shot('special-characters.png', {
    width: 1280,
    dark: false,
    path: '/special-characters/',
    setup: async (page) => {
      await page.fill('#spc-query', 'U+20AC');
      await expectValue(page, '[data-testid=spc-windows]', 'Alt+0128', 'codice Alt');
      await expectValue(page, '[data-testid=spc-entity]', '&euro;', 'entità');
      await page.fill('#spc-query', 'freccia destra');
      await page.getByRole('button', { name: '→ freccia a destra', exact: true }).click();
      await expectValue(page, '[data-testid=spc-code]', 'U+2192', 'codice Unicode');
      await expectValue(page, '[data-testid=spc-entity]', '&rarr;', 'entità');
      await page.waitForTimeout(200);
    },
  });
}
