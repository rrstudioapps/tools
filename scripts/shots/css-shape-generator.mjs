// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di css-shape-generator.
export default async function ({ shot, expectValue }) {
  await shot('css-shape-generator.png', {
    width: 1280,
    dark: false,
    path: '/css-shape-generator/',
    setup: async (page) => {
      const css = '[data-testid=csh-css]';
      await expectValue(page, css, 'border-radius: 30% 70% 70% 30% / 30% 30% 70% 70%;', 'angoli iniziali');
      await page.getByTestId('csh-preset-leaf').click();
      await expectValue(page, css, 'border-radius: 80% 0;', 'preset foglia');
      await page.getByRole('button', { name: 'Onde', exact: true }).click();
      await page.waitForSelector('[data-testid=csh-wave]');
      await page.getByRole('button', { name: 'Blob', exact: true }).click();
      await page.waitForSelector('[data-testid=csh-blob]');
      await page.getByRole('button', { name: 'Ritaglio', exact: true }).click();
      await expectValue(page, css, 'clip-path: polygon(50% 0, 100% 100%, 0 100%);', 'triangolo');
      await page.selectOption('#csh-polygon', 'hexagon');
      await page.getByTestId('csh-handle-0').focus();
      await page.keyboard.press('ArrowRight');
      await expectValue(page, css, 'clip-path: polygon(26% 0, 75% 0, 100% 50%, 75% 100%, 25% 100%, 0 50%);', 'frecce sul primo punto');
      // stato della schermata: la stella
      await page.selectOption('#csh-polygon', 'star');
      await page.waitForTimeout(200);
    },
  });
}
