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
      const code = await page.getByTestId('esg-code').textContent();
      for (const part of ['mailto:giulia.bianchi@example.com', 'tel:+39061234567', 'https://www.example.com/', 'border-right:3px solid #1d4ed8']) {
        if (!code.includes(part)) throw new Error('firma: manca «' + part + '»');
      }
      await page.waitForTimeout(200);
    },
  });
}
