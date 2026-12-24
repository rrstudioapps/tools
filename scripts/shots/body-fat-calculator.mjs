// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di body-fat-calculator.
export default async function ({ shot, expectValue }) {
  await shot('body-fat-calculator.png', {
    width: 1280,
    dark: false,
    path: '/body-fat-calculator/',
    setup: async (page) => {
      // valori iniziali: uomo, 178 cm, collo 38, vita 85, fianchi 98, 75 kg
      await expectValue(page, '[data-testid=bfc-fat]', '16,4%', 'grasso uomo');
      await expectValue(page, '[data-testid=bfc-whr]', '0,87', 'vita-fianchi');
      await page.getByRole('button', { name: 'Donna', exact: true }).click();
      await page.fill('#bfc-height', '165');
      await page.fill('#bfc-neck', '32');
      await page.fill('#bfc-waist', '70');
      await page.fill('#bfc-hip', '95');
      await page.fill('#bfc-weight', '60');
      await expectValue(page, '[data-testid=bfc-fat]', '24,9%', 'grasso donna');
      await expectValue(page, '[data-testid=bfc-fatMass]', '14,9 kg', 'massa grassa');
      await expectValue(page, '[data-testid=bfc-leanMass]', '45,1 kg', 'massa magra');
      await expectValue(page, '[data-testid=bfc-whtr]', '0,42', 'vita-altezza');
    },
  });
}
