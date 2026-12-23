// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di css-layout-generator.
export default async function ({ shot }) {
  await shot('css-layout-generator.png', {
        width: 1280,
        dark: false,
        path: '/css-layout-generator/',
        setup: async (page) => {
          const css = async (part, what) => {
            await page.waitForFunction((p) => document.querySelector('[data-testid=cly-css]')?.textContent?.includes(p), part, { timeout: 5000 }).catch(() => {});
            const out = await page.getByTestId('cly-css').innerText();
            if (!out.includes(part)) throw new Error(what + ': manca «' + part + '» nel CSS:\n' + out);
          };
          await css('grid-template-columns: repeat(3, 1fr);', 'predefinito');
          await page.fill('#cly-cols-count', '4');
          await css('grid-template-columns: repeat(4, 1fr);', 'quattro colonne');
          // template non valido
          await page.selectOption('#cly-cols-mode', 'template');
          await page.fill('#cly-cols-template', 'x; y');
          await page.waitForSelector('[data-testid=cly-error-tracks]');
          await page.fill('#cly-cols-template', 'repeat(auto-fit, minmax(160px, 1fr))');
          await css('grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));', 'template');
          // aree con nome
          await page.getByTestId('cly-areas-sample').click();
          await css('"header header"', 'aree');
          await page.getByTestId('cly-areas').fill('a b\nb a');
          await page.waitForSelector('[data-testid=cly-error-areas]');
          // Flexbox
          await page.getByRole('button', { name: 'Flexbox', exact: true }).click();
          await page.selectOption('#cly-wrap', 'wrap');
          await page.selectOption('#cly-jc', 'center');
          await page.fill('#cly-count', '8');
          await page.fill('#cly-grow', '1');
          await page.fill('#cly-basis', '160px');
          await css('flex-wrap: wrap;', 'wrap');
          await css('justify-content: center;', 'justify');
          await css('flex: 1 1 160px;', 'flex');
          await page.selectOption('#cly-ov-n', '2');
          await page.fill('#cly-ov-grow', '3');
          await page.getByTestId('cly-ov-apply').click();
          await css('.item-2 {\n  flex: 3 1 auto;\n}', 'eccezione');
          const cells = await page.locator('[data-testid=cly-preview] .cell').count();
          if (cells !== 8) throw new Error('elementi in anteprima: ' + cells);
          await page.waitForTimeout(200);
        },
      });
}
