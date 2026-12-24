// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di npv-irr-calculator.
export default async function ({ shot, expectValue }) {
  await shot('npv-irr-calculator.png', {
    width: 1280,
    dark: false,
    path: '/npv-irr-calculator/',
    setup: async (page) => {
      await page.fill('#npi-rate', '8');
      await page.fill('#npi-flows', '-10000\n2750\n4250\n3250\n2750');
      await expectValue(page, '[data-testid=npi-npv]', '791,27', 'VAN');
      await expectValue(page, '[data-testid=npi-payback]', '2,92 periodi', 'recupero');
      await expectValue(page, '[data-testid=npi-total]', '3.000,00', 'somma');
      await page.fill('#npi-flows', 'ciao');
      await page.waitForSelector('[data-testid=npi-error]');
      await page.fill('#npi-flows', '-10000\n2750\n4250\n3250\n2750');
      await expectValue(page, '[data-testid=npi-npv]', '791,27', 'VAN di nuovo');
    },
  });
}
