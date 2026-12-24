// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di text-similarity.
export default async function ({ shot, expectValue }) {
  await shot('text-similarity.png', {
    width: 1280,
    dark: false,
    path: '/text-similarity/',
    setup: async (page) => {
      // vettore noto: kitten/sitting distano 3 (1 - 3/7 = 57,14%)
      await page.fill('#tsm-a', 'kitten');
      await page.fill('#tsm-b', 'sitting');
      await page.getByTestId('tsm-run').click();
      await expectValue(page, '[data-testid=tsm-levenshtein]', '57,14%', 'Levenshtein kitten/sitting');
      await page.getByTestId('tsm-example').click();
      await page.waitForSelector('[data-testid=tsm-marked-a] mark');
      const marked = await page.locator('[data-testid=tsm-marked-a] mark').first().innerText();
      if (!marked.startsWith('Il gatto nero dorme sul divano')) throw new Error('passaggio comune inatteso: ' + marked);
    },
  });
}
