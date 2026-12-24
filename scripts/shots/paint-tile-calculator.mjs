// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di paint-tile-calculator.
export default async function ({ shot, expectValue }) {
  await shot('paint-tile-calculator.png', {
    width: 1280,
    dark: false,
    path: '/paint-tile-calculator/',
    setup: async (page) => {
      const mode = (name) => page.getByRole('button', { name, exact: true }).click();
      // piastrelle: 12 m², 30×30, fuga 2 mm, sfrido 10% → 145 pezzi, 14 scatole da 11
      await mode('Piastrelle');
      await expectValue(page, '[data-testid=ptc-out-tiles]', '145');
      await expectValue(page, '[data-testid=ptc-out-boxes]', '14');
      // parati: perimetro 14 m, telo 280 cm, 3 teli per rotolo
      await mode('Parati');
      await expectValue(page, '[data-testid=ptc-out-rolls]', '9');
      // battiscopa: (14 − 0,9) × 1,1 = 14,41 m, aste da 2,4 m
      await mode('Battiscopa');
      await expectValue(page, '[data-testid=ptc-out-bars]', '7');
      // pittura: 4×3×2,7 meno porta e finestra (3,57 m²), due mani a 10 m²/l
      await mode('Pittura');
      await expectValue(page, '[data-testid=ptc-out-area]', '34,23 m²');
      await expectValue(page, '[data-testid=ptc-out-liters]', '6,85 l');
      await expectValue(page, '[data-testid=ptc-out-cans]', '3');
    },
  });
}
