// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di sri-hash-generator (vettore della specifica SRI).
export default async function ({ shot, expectValue }) {
  await shot('sri-hash-generator.png', {
    width: 1280,
    dark: false,
    path: '/sri-hash-generator/',
    setup: async (page) => {
      const hash = 'sha384-H8BRh8j48O9oYatfu5AZzq6A9RINhZO5H16dQZngK7T62em8MUt1FLm52t+eX6xO';
      await page.fill('#sri-in', "alert('Hello, world.');");
      await page.fill('#sri-url', 'https://cdn.example.com/hello.js');
      await expectValue(page, '[data-testid=sri-integrity]', hash, 'valore integrity');
      await expectValue(page, '[data-testid=sri-tag]', `<script src="https://cdn.example.com/hello.js" integrity="${hash}" crossorigin="anonymous"></script>`, 'tag script');
      await page.fill('#sri-expected', 'sha384-AAAA');
      await expectValue(page, '[data-testid=sri-verdict]', "Non corrisponde: l'impronta SHA-384 è diversa e il browser bloccherebbe la risorsa.", 'verifica fallita');
      await page.fill('#sri-expected', hash);
      await expectValue(page, '[data-testid=sri-verdict]', 'Corrisponde (SHA-384).', 'verifica riuscita');
    },
  });
}
