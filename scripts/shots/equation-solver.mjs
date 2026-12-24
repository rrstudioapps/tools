// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, must }) {
  await shot('equation-solver.png', {
    width: 1280,
    dark: false,
    path: '/equation-solver/',
    setup: async (page) => {
      const has = async (testid, text) => {
        await page.waitForFunction(([id, t]) => document.querySelector(`[data-testid=${id}]`)?.textContent?.includes(t), [testid, text], { timeout: 5000 }).catch(() => {});
        const got = await page.getByTestId(testid).textContent();
        must(got.includes(text), `equation-solver ${testid}: atteso «${text}», trovato «${got}»`);
      };
      await page.selectOption('#eqs-kind', 'sys2');
      for (const [i, v] of ['2', '1', '5', '1', '-1', '1'].entries()) await page.fill(`#eqs-c${i}`, v);
      await has('eqs-root-0', 'x = 2');
      await has('eqs-root-1', 'y = 1');
      await page.selectOption('#eqs-kind', 'quadratic');
      await page.fill('#eqs-c0', '1');
      await page.fill('#eqs-c1', '-1');
      await page.fill('#eqs-c2', '-1');
      await has('eqs-root-0', 'x₁ = (1 - √5)/2');
      await has('eqs-root-1', 'x₂ = (1 + √5)/2');
      await has('eqs-root-1', '≈ 1,61803398');
    },
  });
}
