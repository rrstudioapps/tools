// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di svg-pattern-generator: nido d'ape, poi onde ruotate di 45 gradi; si controllano misure, CSS e download.
export default async function ({ shot, expectValue }) {
  await shot('svg-pattern-generator.png', {
    width: 1280,
    dark: false,
    path: '/svg-pattern-generator/',
    setup: async (page) => {
      await page.selectOption('#spg-type', 'hexagons');
      // passo 32: altezza round(32·√3) = 55
      await expectValue(page, '[data-testid=spg-size]', 'Piastrella di 32×55 px', 'misure degli esagoni');
      await page.selectOption('#spg-type', 'waves');
      await page.selectOption('#spg-angle', '45');
      // lato round(32·√2) = 45
      await expectValue(page, '[data-testid=spg-size]', 'Piastrella di 45×45 px', 'misure a 45 gradi');
      const css = await page.inputValue('#spg-css');
      if (!css.includes('background-image: url("data:image/svg+xml,') || !css.includes('background-size: 45px 45px;')) throw new Error('css inatteso: ' + css.slice(0, 120));
      for (const [id, name] of [['spg-svg', 'motivo-onde.svg'], ['spg-png', 'motivo-onde.png']]) {
        const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId(id).click()]);
        if (dl.suggestedFilename() !== name) throw new Error('nome: ' + dl.suggestedFilename());
      }
    },
  });
}
