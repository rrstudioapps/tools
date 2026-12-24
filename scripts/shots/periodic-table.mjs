// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di periodic-table.
export default async function ({ shot, expectValue }) {
  await shot('periodic-table.png', {
    width: 1280,
    dark: false,
    path: '/periodic-table/',
    setup: async (page) => {
      await page.fill('#ptb-query', 'ferro');
      await expectValue(page, '[data-testid=ptb-count]', 'Elementi trovati: 1');
      await expectValue(page, '[data-testid=ptb-config]', '[Ar] 3d⁶ 4s²');
      await page.fill('#ptb-query', '');
      await page.locator('[data-z="29"]').click();
      await expectValue(page, '[data-testid=ptb-config]', '[Ar] 3d¹⁰ 4s¹');
      await expectValue(page, '[data-testid=ptb-name]', 'Rame (Cu)');
    },
  });
}
