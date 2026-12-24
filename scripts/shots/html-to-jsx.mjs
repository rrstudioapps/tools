// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di html-to-jsx.
export default async function ({ shot, expectValue }) {
  await shot('html-to-jsx.png', {
    width: 1280,
    dark: false,
    path: '/html-to-jsx/',
    setup: async (page) => {
      await page.fill('#hjx-input', '<label class="a" for="b">Nome</label>');
      await expectValue(page, '#hjx-output', '<label className="a" htmlFor="b">Nome</label>\n', 'conversione semplice');
      await page.getByTestId('hjx-example').click();
      await page.getByTestId('hjx-component').check();
      await page.fill('#hjx-name', 'email card');
      await page.waitForFunction(`document.querySelector('#hjx-output').value.includes('function EmailCard(')`, null, { timeout: 5000 }).catch(() => {});
      const out = await page.inputValue('#hjx-output');
      for (const needle of ["ComponentPropsWithoutRef<'div'>", 'style={{ marginTop: "8px", WebkitUserSelect: "none" }} {...props}', 'defaultValue="ada@example.com"', 'viewBox="0 0 24 24"', 'strokeWidth="2"', '{/* card */}']) {
        if (!out.includes(needle)) throw new Error('nel JSX manca «' + needle + '»: ' + out);
      }
    },
  });
}
