// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di word-cloud.
export default async function ({ shot }) {
  await shot('word-cloud.png', {
    width: 1280,
    dark: false,
    path: '/word-cloud/',
    setup: async (page) => {
      await page.getByTestId('wcl-example').click();
      await page.waitForSelector('[data-testid=wcl-svg] text');
      // la parola più frequente dell'esempio italiano è «mare» (le parole comuni sono tolte)
      const first = (await page.locator('[data-testid=wcl-svg] text').first().textContent())?.trim();
      if (first !== 'mare') throw new Error('prima parola: ' + first);
      const info = await page.getByTestId('wcl-info').innerText();
      if (!info.includes('italiano')) throw new Error('lingua non riconosciuta: ' + info);
    },
  });
}
