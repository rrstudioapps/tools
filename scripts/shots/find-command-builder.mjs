// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di find-command-builder.
export default async function ({ shot, expectValue }) {
  await shot('find-command-builder.png', {
    width: 1280,
    dark: false,
    path: '/find-command-builder/',
    setup: async (page) => {
      await page.fill('#fnd-names', '*.log');
      await page.selectOption('#fnd-type', 'f');
      await page.fill('#fnd-excludes', 'node_modules\n.git');
      await page.fill('#fnd-time', '30');
      await page.selectOption('#fnd-action', 'delete');
      await expectValue(
        page,
        '[data-testid=fnd-command-out]',
        "find . ! -name node_modules ! -path './node_modules/*' ! -path './*/node_modules/*' ! -name .git ! -path './.git/*' ! -path './*/.git/*' -type f -name '*.log' -mtime +30 -delete",
        'comando find',
      );
    },
  });
}
