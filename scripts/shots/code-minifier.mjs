// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di code-minifier.
export default async function ({ shot, expectValue }) {
  await shot('code-minifier.png', {
    width: 1280,
    dark: false,
    path: '/code-minifier/',
    setup: async (page) => {
      await page.fill('#cmin-in', 'a { margin : 0px ; color : #ffffff ; } /* x */ b::after { content: "a;}" }');
      await expectValue(page, '[data-testid=cmin-out]', 'a{margin:0;color:#fff}b::after{content:"a;}"}', 'CSS minificato');
      await page.getByRole('button', { name: 'Esempio', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('#cmin-out').value.includes('calc(100% - 2 * 10px)'));
      const out = await page.locator('#cmin-out').inputValue();
      if (out.includes('/*') || out.includes('\n') || !out.includes('#fff')) throw new Error('CSS di esempio non minificato: ' + out);
      const saved = await page.getByTestId('cmin-percent').innerText();
      if (!/^[1-9]/.test(saved)) throw new Error('percentuale inattesa: ' + saved);
      // HTML
      await page.getByRole('button', { name: 'HTML', exact: true }).click();
      await page.getByRole('button', { name: 'Esempio', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('#cmin-out').value.startsWith('<!DOCTYPE html><html'));
      const html = await page.locator('#cmin-out').inputValue();
      if (html.includes('<!--') || !html.includes('<pre>  testo\n     con spazi  </pre>')) throw new Error('HTML minificato in modo inatteso: ' + html);
      // formatta
      await page.getByRole('button', { name: 'Formatta', exact: true }).click();
      await page.waitForFunction(() => document.querySelector('#cmin-out').value.includes('\n  <head>'));
      await page.waitForTimeout(200);
    },
  });
}
