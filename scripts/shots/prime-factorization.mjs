// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('prime-factorization.png', {
    width: 1280,
    dark: false,
    path: '/prime-factorization/',
    setup: async (page) => {
      await page.fill('#pfz-num', '360');
      await page.getByTestId('pfz-go').click();
      await expectValue(page, '[data-testid=pfz-factors]', '2^3 × 3^2 × 5', 'fattori');
      await expectValue(page, '[data-testid=pfz-count]', '24', 'divisori');
      await expectValue(page, '[data-testid=pfz-sum]', '1170', 'somma');
    },
  });
}
