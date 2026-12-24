// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di savings-goal.
export default async function ({ shot, expectValue }) {
  await shot('savings-goal.png', {
    width: 1280,
    dark: false,
    path: '/savings-goal/',
    setup: async (page) => {
      // il mese di arrivo dipende da oggi: lo si fissa perché lo screenshot sia sempre uguale
      await page.clock.setFixedTime(new Date('2026-12-07T10:00:00Z'));
      await page.fill('#sgo-target', '10.000');
      await page.getByRole('button', { name: 'Quando ci arrivo', exact: true }).click();
      await page.fill('#sgo-monthly', '300');
      await expectValue(page, '[data-testid=sgo-headline]', '2 anni e 10 mesi', 'tempo senza interessi');
      await page.fill('#sgo-monthly', '0');
      await page.waitForSelector('[data-testid=sgo-error]');
      await page.getByRole('button', { name: 'Quanto al mese', exact: true }).click();
      await page.fill('#sgo-duration', '2');
      await expectValue(page, '[data-testid=sgo-headline]', '416,67 € al mese', 'versamento senza interessi');
      await page.fill('#sgo-duration', '3');
      await page.fill('#sgo-initial', '1.000');
      await page.fill('#sgo-rate', '3');
      await expectValue(page, '[data-testid=sgo-headline]', '236,74 € al mese', 'versamento con interessi');
      await expectValue(page, '[data-testid=sgo-deposited]', '9.522,64 €', 'versato');
      await expectValue(page, '[data-testid=sgo-interest]', '477,71 €', 'interessi');
      await expectValue(page, '[data-testid=sgo-balance]', '10.000,35 €', 'saldo finale');
      await expectValue(page, '[data-testid=sgo-plain]', '250,00 €', 'senza interessi');
      await expectValue(page, '[data-testid=sgo-arrival]', 'Mese di arrivo, se cominci questo mese: novembre 2029.', 'mese di arrivo');
      await page.waitForTimeout(200);
    },
  });
}
