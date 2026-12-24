// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('stack-trace-reader.png', {
    width: 1280,
    dark: false,
    path: '/stack-trace-reader/',
    setup: async (page) => {
      await page.getByTestId('str-example').click();
      await expectValue(page, '[data-testid=str-lang]', 'Formato riconosciuto: Java / Kotlin', 'formato');
      await expectValue(page, '[data-testid=str-focus]', 'Config.java:41', 'riga da guardare');
    },
  });
}
