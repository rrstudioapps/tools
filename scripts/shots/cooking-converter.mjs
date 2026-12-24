// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di cooking-converter.
export default async function ({ shot, expectValue }) {
  await shot('cooking-converter.png', {
    width: 1280,
    dark: false,
    path: '/cooking-converter/',
    setup: async (page) => {
      // forno: 180 °C statico
      await page.getByRole('button', { name: 'Forno', exact: true }).click();
      await expectValue(page, '[data-testid=cko-oven-fan]', '160 °C');
      await expectValue(page, '[data-testid=cko-oven-f]', '356 °F');
      await expectValue(page, '[data-testid=cko-oven-gas]', '4');
      // ricetta: da 4 a 6 persone
      await page.getByRole('button', { name: 'Ricetta', exact: true }).click();
      await page.fill('#cko-recipe', '200 g di farina\n2 uova\n1/2 tazza di latte\nCuoci 30 minuti a 180 °C');
      await expectValue(page, '[data-testid=cko-recipe-out]', '300 g di farina\n3 uova\n3/4 tazza di latte\nCuoci 30 minuti a 180 °C');
      // teglie: da 24 a 28 cm, (28/24)² = 1,36
      await page.getByRole('button', { name: 'Teglie', exact: true }).click();
      await expectValue(page, '[data-testid=cko-pan-factor]', 'Moltiplica le dosi per 1,36');
      // dosi: 2 tazze USA di farina, 2 × 236,588 × 0,53 = 250,8 g
      await page.getByRole('button', { name: 'Dosi', exact: true }).click();
      await page.fill('#cko-amount', '2');
      await expectValue(page, '[data-testid=cko-out-g]', '251');
      await expectValue(page, '[data-testid=cko-out-ml]', '473');
    },
  });
}
