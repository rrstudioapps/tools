// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di license-generator.
export default async function ({ shot, expectValue }) {
  await shot('license-generator.png', {
    width: 1280,
    dark: false,
    path: '/license-generator/',
    setup: async (page) => {
      const waitOut = async (needle) => {
        await page
          .waitForFunction(`(document.querySelector('[data-testid=lic-output]')?.textContent ?? '').includes(${JSON.stringify(needle)})`, null, { timeout: 5000 })
          .catch(() => {
            throw new Error('nel testo manca «' + needle + '»');
          });
      };
      await page.selectOption('#lic-id', 'GPL-3.0');
      await expectValue(page, '[data-testid=lic-spdx]', 'SPDX-License-Identifier: GPL-3.0-or-later', 'SPDX GPL');
      await page.getByTestId('lic-later').uncheck();
      await expectValue(page, '[data-testid=lic-spdx]', 'SPDX-License-Identifier: GPL-3.0-only', 'SPDX only');
      await page.selectOption('#lic-id', 'MIT');
      await page.fill('#lic-year', '26');
      await page.waitForSelector('[data-testid=lic-error]');
      await page.fill('#lic-year', '2026');
      await page.fill('#lic-holder', 'Mario Rossi');
      await waitOut('Copyright (c) 2026 Mario Rossi');
      await expectValue(page, '[data-testid=lic-spdx]', 'SPDX-License-Identifier: MIT', 'SPDX MIT');
    },
  });
}
