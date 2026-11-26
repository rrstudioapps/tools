// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, must }) {
  await shot('gitignore-generator.png', {
    width: 1280,
    dark: false,
    path: '/gitignore-generator/',
    setup: async (page) => {
      for (const id of ['node', 'react', 'vscode', 'macos']) await page.getByTestId('gig-t-' + id).check();
      await page.getByTestId('gig-ec-on').check();
      await page.waitForFunction(() => document.querySelector('[data-testid=gig-ec-out]'));
      const out = await page.getByTestId('gig-out').textContent();
      must(out.includes('# Node.js\nnode_modules/') && out.includes('# macOS\n.DS_Store'), 'sezioni mancanti nel .gitignore');
      must(out.split('\n').filter((l) => l === '.eslintcache').length === 1, '.eslintcache duplicato');
      const stats = (await page.getByTestId('gig-stats').textContent()) ?? '';
      must(/4 righe doppie/.test(stats), 'statistiche inattese: ' + stats);
      const ec = (await page.getByTestId('gig-ec-out').textContent()) ?? '';
      must(ec.includes('indent_size = 2') && ec.includes('root = true'), '.editorconfig inatteso');
      await page.selectOption('#gig-style', 'tab');
      await page.waitForFunction(() => document.querySelector('[data-testid=gig-ec-out]')?.textContent?.includes('indent_style = tab'));
      await page.selectOption('#gig-style', 'space');
      await page.waitForTimeout(200);
    },
  });
}
