// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di css-easing-generator.
export default async function ({ shot, expectValue }) {
  await shot('css-easing-generator.png', {
    width: 1280,
    dark: false,
    path: '/css-easing-generator/',
    setup: async (page) => {
      const result = '[data-testid=cse-result]';
      await expectValue(page, result, 'cubic-bezier(0.25, 0.1, 0.25, 1)', 'curva iniziale');
      await page.selectOption('#cse-preset', 'easeOutBack');
      await expectValue(page, result, 'cubic-bezier(0.34, 1.56, 0.64, 1)', 'preset');
      await page.getByTestId('cse-handle-1').focus();
      await page.keyboard.press('ArrowRight');
      await expectValue(page, result, 'cubic-bezier(0.35, 1.56, 0.64, 1)', 'frecce sul punto 1');
      await page.fill('#cse-text', 'cubic-bezier(2, 0, 1, 1)');
      await page.waitForSelector('[data-testid=cse-error]');
      await page.fill('#cse-text', 'cubic-bezier(0.34, 1.56, 0.64, 1)');
      await expectValue(page, '[data-testid=cse-transition]', 'transition: transform 600ms cubic-bezier(0.34, 1.56, 0.64, 1);', 'transizione');
      // molla: rimane lo stato della schermata
      await page.getByRole('button', { name: 'Molla', exact: true }).click();
      await page.waitForFunction(`document.querySelector('${result}')?.textContent?.trim().startsWith('linear(0, ')`);
      await page.waitForTimeout(200);
    },
  });
}
