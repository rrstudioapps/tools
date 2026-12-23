// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di fancy-text-generator.
export default async function ({ shot, expectValue }) {
  await shot('fancy-text-generator.png', {
    width: 1280,
    dark: false,
    path: '/fancy-text-generator/',
    setup: async (page) => {
      await page.fill('#fnc-text', 'Ciao 2026');
      await expectValue(page, '[data-testid=fnc-out-bold]', '𝐂𝐢𝐚𝐨 𝟐𝟎𝟐𝟔', 'grassetto');
      await expectValue(page, '[data-testid=fnc-out-circled]', 'Ⓒⓘⓐⓞ ②⓪②⑥', 'cerchiato');
      await expectValue(page, '[data-testid=fnc-out-upsideDown]', '9ᄅ0ᄅ oɐᴉƆ', 'capovolto');
      const warn = await page.getByTestId('fnc-warn').innerText();
      if (!/accessibilità/i.test(warn)) throw new Error('avviso di accessibilità mancante: ' + warn);
      await page.getByRole('button', { name: 'Copia in stile Grassetto', exact: true }).click();
      await page.waitForTimeout(200);
    },
  });
}
