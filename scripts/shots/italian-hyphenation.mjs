// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di italian-hyphenation.
export default async function ({ shot, expectValue }) {
  await shot('italian-hyphenation.png', {
    width: 1280,
    dark: false,
    path: '/italian-hyphenation/',
    setup: async (page) => {
      await page.fill('#ihy-text', 'La maestra ha paura del transatlantico.');
      await expectValue(page, '[data-testid=ihy-output]', 'La ma-e-stra ha pa-u-ra del tran-sa-tlan-ti-co.');
      await expectValue(page, '[data-testid=ihy-counts]', 'Parole: 6 · Sillabe: 14');
    },
  });
}
