// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di openapi-viewer.
export default async function ({ shot, expectValue }) {
  await shot('openapi-viewer.png', {
    width: 1280,
    dark: false,
    path: '/openapi-viewer/',
    setup: async (page) => {
      await page.getByTestId('oav-example').click();
      // tre operazioni nell'esempio
      await expectValue(page, '[data-testid=oav-summary]', 'OpenAPI 3.1.0: 3 operazioni.', 'riepilogo');
      await page.fill('#oav-query', 'aggiunge');
      await expectValue(page, '[data-testid=oav-found]', '1 operazione trovata', 'ricerca');
      await page.getByTestId('oav-op').click();
      await page.waitForFunction(() => {
        const curl = document.querySelector('[data-testid=oav-curl]')?.textContent ?? '';
        return curl.startsWith("curl -X POST 'https://api.example.com/v1/books'") && curl.includes('Bearer <TOKEN>');
      });
    },
  });
}
