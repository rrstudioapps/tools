// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di tar-command-builder.
export default async function ({ shot, expectValue }) {
  await shot('tar-command-builder.png', {
    width: 1280,
    dark: false,
    path: '/tar-command-builder/',
    setup: async (page) => {
      await page.fill('#trc-archive', 'progetto.tar.gz');
      await page.fill('#trc-files', 'sito\nnote.txt');
      await page.fill('#trc-basedir', 'lavoro');
      await page.fill('#trc-excludes', 'node_modules/');
      await expectValue(page, '[data-testid=trc-command]', 'tar -czvf progetto.tar.gz --exclude=node_modules -C lavoro -- sito note.txt', 'comando tar');
      await expectValue(
        page,
        '[data-testid=trc-zip]',
        `(cd -- lavoro && zip -r "$OLDPWD"/progetto.zip sito note.txt -x node_modules 'node_modules/*' '*/node_modules' '*/node_modules/*')`,
        'comando zip',
      );
    },
  });
}
