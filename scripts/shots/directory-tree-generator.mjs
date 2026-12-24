// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di directory-tree-generator.
export default async function ({ shot, expectValue }) {
  await shot('directory-tree-generator.png', {
    width: 1280,
    dark: false,
    path: '/directory-tree-generator/',
    setup: async (page) => {
      await page.fill('#dtr-input', 'app/src/main.ts\napp/README.md');
      await expectValue(page, '#dtr-output', 'app/\n├── src/\n│   └── main.ts\n└── README.md\n', 'albero da percorsi');
      await page.getByTestId('dtr-example').click();
      await page.waitForFunction(`document.querySelector('#dtr-output').value.includes('package.json')`, null, { timeout: 5000 }).catch(() => {});
      const out = await page.inputValue('#dtr-output');
      for (const needle of ['progetto/', '│   ├── core/', '# punto di ingresso', '# dipendenze', '└── README.md']) {
        if (!out.includes(needle)) throw new Error('nell\u2019albero manca «' + needle + '»: ' + out);
      }
      await expectValue(page, '[data-testid=dtr-stats]', 'Cartelle: 3, file: 6.', 'conteggio');
    },
  });
}
