// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di diff-viewer.
export default async function ({ shot, expectValue }) {
  await shot('diff-viewer.png', {
    width: 1280,
    dark: false,
    path: '/diff-viewer/',
    setup: async (page) => {
      const patch = [
        'diff --git a/src/saluto.js b/src/saluto.js',
        '--- a/src/saluto.js',
        '+++ b/src/saluto.js',
        '@@ -1,3 +1,4 @@',
        ' function saluto(nome) {',
        "-  return 'Ciao ' + nome;",
        "+  const chi = nome || 'mondo';",
        "+  return 'Ciao ' + chi;",
        ' }',
        'diff --git a/vecchio.txt b/nuovo.txt',
        'similarity index 100%',
        'rename from vecchio.txt',
        'rename to nuovo.txt',
        '',
      ].join('\n');
      await page.fill('#dfv-in', patch);
      await expectValue(page, '[data-testid=dfv-stats]', 'File: 2 · righe aggiunte: 2 · righe tolte: 1');
      await page.fill('#dfv-original', "function saluto(nome) {\n  return 'Ciao ' + nome;\n}\n");
      await page.getByTestId('dfv-apply').click();
      await expectValue(page, '[data-testid=dfv-out]', "function saluto(nome) {\n  const chi = nome || 'mondo';\n  return 'Ciao ' + chi;\n}");
    },
  });
}
