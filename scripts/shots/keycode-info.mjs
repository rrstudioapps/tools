// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di keycode-info.
export default async function ({ shot, expectValue }) {
  await shot('keycode-info.png', {
    width: 1280,
    dark: false,
    path: '/keycode-info/',
    setup: async (page) => {
      await page.getByTestId('kci-capture').focus();
      await page.keyboard.press('Space');
      await expectValue(page, '[data-testid=kci-combo]', 'Space', 'spazio');
      await expectValue(page, '[data-testid=kci-code]', 'Space', 'code dello spazio');
      await page.keyboard.press('Control+Shift+KeyS');
      await expectValue(page, '[data-testid=kci-combo]', 'Ctrl+Shift+S', 'combinazione');
      await expectValue(page, '[data-testid=kci-code]', 'KeyS', 'code');
      await expectValue(page, '[data-testid=kci-keycode]', '83', 'keyCode');
      await expectValue(page, '[data-testid=kci-snippet-angular]', '(keydown.control.shift.s)="onKey($event)"', 'snippet Angular');
      await page.waitForTimeout(200);
    },
  });
}
