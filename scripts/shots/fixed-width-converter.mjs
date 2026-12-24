// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('fixed-width-converter.png', {
    width: 1280,
    dark: false,
    path: '/fixed-width-converter/',
    setup: async (page) => {
      await page.getByTestId('fxw-example').click();
      await expectValue(page, '[data-testid=fxw-width]', 'Larghezza della riga: 37 caratteri.', 'larghezza');
      await expectValue(page, '[data-testid=fxw-report] p', '3 righe.', 'righe lette');
      await page.waitForFunction(() => document.querySelector('[data-testid=fxw-output]')?.textContent?.includes('B017;Staffa angolare;8;1.20'));
    },
  });
}
