// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di unit-price-comparison.
export default async function ({ shot }) {
  await shot('unit-price-comparison.png', {
    width: 1280,
    dark: false,
    path: '/unit-price-comparison/',
    setup: async (page) => {
      await page.fill('#upc-name-0', 'Pasta 500 g');
      await page.fill('#upc-price-0', '0,89');
      await page.fill('#upc-qty-0', '500');
      await page.fill('#upc-name-1', 'Pasta 1 kg, 3x2');
      await page.fill('#upc-price-1', '1,95');
      await page.fill('#upc-qty-1', '1');
      await page.selectOption('#upc-unit-1', 'kg');
      await page.selectOption('#upc-offer-1', 'nxm');
      // 0,89 € per 500 g = 1,78 €/kg; 3x2 da 1,95 €: 3,90 € per 3 kg = 1,30 €/kg
      const has = async (needle) => {
        await page.waitForFunction(`(document.querySelector('[data-testid=upc-mass]')?.textContent ?? '').includes(${JSON.stringify(needle)})`, null, { timeout: 5000 }).catch(() => {});
        const text = await page.getByTestId('upc-mass').textContent();
        if (!text.includes(needle)) throw new Error('nel confronto manca «' + needle + '»: ' + text.slice(0, 300));
      };
      await has('1,30 €/kg');
      await has('1,78 €/kg');
      await has('paghi 3,90 € per 3 confezioni');
      await has('Conviene Pasta 1 kg, 3x2');
    },
  });
}
