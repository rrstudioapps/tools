// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di training-zones.
export default async function ({ shot, expectValue }) {
  await shot('training-zones.png', {
    width: 1280,
    dark: false,
    path: '/training-zones/',
    setup: async (page) => {
      // massimale: 100 kg per 5 ripetizioni (Epley 116,7, Brzycki 112,5)
      await page.getByRole('button', { name: 'Massimale (1RM)', exact: true }).click();
      await page.fill('#trz-weight', '100');
      await page.fill('#trz-reps', '5');
      await expectValue(page, '[data-testid=trz-rm]', '114,6 kg', 'massimale medio');
      await expectValue(page, '[data-testid=trz-load-80] td', '92,5 kg', 'carico all\'80%');
      await page.fill('#trz-reps', '20');
      await page.waitForSelector('[data-testid=trz-rm-error]');
      // zone cardio
      await page.getByRole('button', { name: 'Zone cardio', exact: true }).click();
      await page.fill('#trz-age', '40');
      await expectValue(page, '[data-testid=trz-hrmax]', 'FC massima stimata: 180 bpm', 'massima stimata');
      await expectValue(page, '[data-testid=trz-zone-3] td:nth-of-type(2)', '126–144', 'zona 3 in percentuale');
      await page.getByRole('button', { name: 'Karvonen', exact: true }).click();
      await page.waitForSelector('[data-testid=trz-hr-error]');
      await page.fill('#trz-rest', '60');
      await expectValue(page, '[data-testid=trz-zone-3] td:nth-of-type(2)', '144–156', 'zona 3 con Karvonen');
      await page.waitForTimeout(200);
    },
  });
}
