// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di rsync-command-builder.
export default async function ({ shot, expectValue }) {
  await shot('rsync-command-builder.png', {
    width: 1280,
    dark: false,
    path: '/rsync-command-builder/',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Verso un server', exact: true }).click();
      await page.fill('#rsy-source', 'Le mie foto');
      await page.fill('#rsy-dest', '~/copie');
      await page.fill('#rsy-host', 'example.org');
      await page.fill('#rsy-user', 'anna');
      await page.fill('#rsy-port', '2222');
      await page.fill('#rsy-excludes', '*.tmp\ncache/');
      await page.getByTestId('rsy-del').check();
      await expectValue(
        page,
        '[data-testid=rsy-real]',
        "rsync -avh --delete -e 'ssh -p 2222' --exclude='*.tmp' --exclude=cache/ 'Le mie foto/' anna@example.org:copie",
        'comando rsync',
      );
    },
  });
}
