// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di glob-semver-tester.
export default async function ({ shot, expectValue }) {
  await shot('glob-semver-tester.png', {
      width: 1280,
      dark: false,
      path: '/glob-semver-tester/',
      setup: async (page) => {
        // glob: src/**/*.{ts,js} sui percorsi di esempio (i file nascosti restano fuori)
        await expectValue(page, '[data-testid=gsv-glob-count]', '3 su 8 corrispondono', 'conteggio glob');
        await page.getByTestId('gsv-dot').check();
        await expectValue(page, '[data-testid=gsv-glob-count]', '4 su 8 corrispondono', 'glob con file nascosti');
        await page.getByTestId('gsv-dot').uncheck();
        await page.fill('#gsv-pattern', '[z-a]');
        await page.waitForSelector('[data-testid=gsv-glob-error]');
        await page.fill('#gsv-pattern', '!*.md');
        await expectValue(page, '[data-testid=gsv-glob-count]', '7 su 8 corrispondono', 'negazione');
        await page.fill('#gsv-pattern', 'src/**/*.{ts,js}');
        await expectValue(page, '[data-testid=gsv-glob-count]', '3 su 8 corrispondono', 'glob di nuovo');
        // semver
        await page.getByRole('button', { name: 'Intervalli semver', exact: true }).click();
        await expectValue(page, '[data-testid=gsv-max]', 'Versione massima: 1.10.0', 'massima con ^1.2.3');
        await page.fill('#gsv-range', '~1.2');
        await expectValue(page, '[data-testid=gsv-max]', 'Versione massima: 1.2.3', 'massima con ~1.2');
        await page.fill('#gsv-range', '^^');
        await page.waitForSelector('[data-testid=gsv-range-error]');
        await page.fill('#gsv-range', '^1.2.3 || >=0.9 <1');
        await expectValue(page, '[data-testid=gsv-max]', 'Versione massima: 1.10.0', 'massima con OR');
        await page.waitForTimeout(200);
      },
    });
}
