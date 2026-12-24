// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di dockerfile-generator.
export default async function ({ shot, expectValue }) {
  await shot('dockerfile-generator.png', {
    width: 1280,
    dark: false,
    path: '/dockerfile-generator/',
    setup: async (page) => {
      await page.fill('#dkf-version', '22-alpine');
      await page.waitForSelector('[data-testid=dkf-version-err]');
      await page.getByTestId('dkf-example').click();
      await page.waitForFunction(() => {
        const file = document.querySelector('[data-testid=dkf-file]')?.textContent ?? '';
        return file.includes('FROM node:22-alpine AS deps') && file.includes('CMD ["node", "server.js"]');
      });
      await page.selectOption('#dkf-pm', 'pnpm');
      await page.waitForFunction(() => document.querySelector('[data-testid=dkf-file]')?.textContent?.includes('pnpm install --frozen-lockfile'));
      await expectValue(page, '#dkf-port', '3000', 'porta');
    },
  });
}
