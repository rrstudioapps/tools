// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di email-signature-generator.
export default async function ({ shot }) {
  await shot('email-signature-generator.png', {
    width: 1280,
    dark: false,
    path: '/email-signature-generator/',
    setup: async (page) => {
      await page.fill('#esg-website', 'javascript:alert(1)');
      await page.waitForSelector('[data-testid=esg-err-website]');
      await page.getByTestId('esg-example').click();
      await page.getByRole('button', { name: 'Due colonne', exact: true }).click();
      await page.waitForSelector('[data-testid=esg-frame]');
      await page.frameLocator('[data-testid=esg-frame]').getByText('Giulia Bianchi').waitFor();
      // Il codice si ridisegna dopo il clic su «Due colonne»: si aspetta ogni parte invece di leggerlo una volta sola
      for (const part of ['mailto:giulia.bianchi@example.com', 'tel:+39061234567', 'https://www.example.com/', 'border-right:3px solid #1d4ed8']) {
        await page
          .waitForFunction((p) => document.querySelector('[data-testid=esg-code]')?.textContent?.includes(p), part, { timeout: 5000 })
          .catch(() => {
            throw new Error('firma: manca «' + part + '»');
          });
      }
      await page.waitForTimeout(200);
    },
  });
}
