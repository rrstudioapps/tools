// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('karnaugh-map.png', {
    width: 1280,
    dark: false,
    path: '/karnaugh-map/',
    setup: async (page) => {
      // f = Σm(0,2,5,7,8,10): A'BD e B'D'
      await page.fill('#kmp-minterms', '0,2,5,7,8,10');
      await page.getByTestId('kmp-apply-terms').click();
      await expectValue(page, '[data-testid=kmp-sop]', "(A' · B · D) + (B' · D')", 'somma di prodotti');
      await expectValue(page, '[data-testid=kmp-current]', 'Mintermini: 0, 2, 5, 7, 8, 10. Indifferenze: nessuno.', 'mintermini');
    },
  });
}
