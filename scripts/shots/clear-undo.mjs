// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// «Annulla» dopo «Cancella»: uno strumento con lo stato nel link e uno con i soli campi di testo.
export default async function ({ shot }) {
  const valueIs = (page, sel, value) => page.waitForFunction(([s, v]) => document.querySelector(s)?.value === v, [sel, value]);

  await shot('clear-undo.png', {
    width: 390,
    dark: false,
    path: '/sort-lines/',
    setup: async (page) => {
      await page.fill('#sl-in', 'pera\nmela');
      await valueIs(page, '#sl-out', 'mela\npera');
      await page.locator('[data-shortcut=clear]').click();
      await valueIs(page, '#sl-in', '');
      await page.getByTestId('undo-clear').click();
      await valueIs(page, '#sl-in', 'pera\nmela');
      await valueIs(page, '#sl-out', 'mela\npera');
      // «Cancella» premuto subito dopo «Annulla», mentre il ripristino sta finendo: vince l'ultimo gesto
      await page.locator('[data-shortcut=clear]').click();
      await page.getByTestId('undo-clear').waitFor();
      await page.evaluate(async () => {
        document.querySelector('[data-testid=undo-clear]').click();
        const clear = document.querySelector('[data-shortcut=clear]');
        while (clear.disabled) await new Promise((r) => setTimeout(r, 1));
        clear.click();
      });
      await page.getByTestId('undo-clear').waitFor();
      await valueIs(page, '#sl-in', '');
      // chi ricomincia a scrivere non deve più vedere la proposta
      await page.getByTestId('undo-clear').waitFor();
      await page.locator('#sl-in').pressSequentially('uva');
      await page.getByTestId('undo-clear').waitFor({ state: 'detached' });
      await valueIs(page, '#sl-in', 'uva');
      await page.locator('[data-shortcut=clear]').click();
      await page.getByTestId('undo-clear').waitFor();
    },
  });

  await shot('clear-undo-fields.png', {
    width: 1280,
    dark: true,
    path: '/jwt-decoder/',
    setup: async (page) => {
      const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.c2ln';
      const field = page.locator('main textarea').first();
      await field.fill(jwt);
      await page.getByTestId('jwt-alg').waitFor();
      await page.locator('[data-shortcut=clear]').click();
      await page.getByTestId('jwt-alg').waitFor({ state: 'detached' });
      await page.getByTestId('undo-clear').click();
      await page.getByTestId('jwt-alg').waitFor();
      if ((await field.inputValue()) !== jwt) throw new Error('il token non è tornato');
    },
  });
}
