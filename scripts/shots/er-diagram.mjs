// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export default async function ({ shot, expectValue, must }) {
  await shot('er-diagram.png', {
    width: 1280,
    dark: false,
    path: '/er-diagram/',
    setup: async (page) => {
      await page.getByTestId('erd-example').click();
      await expectValue(page, '[data-testid=erd-count]', 'Tabelle: 3 · relazioni: 2', 'conteggio');
      must((await page.getByTestId('erd-notes').count()) === 0, "l'esempio si legge per intero");
      const handle = page.getByRole('button', { name: 'Sposta la tabella prestiti', exact: true });
      // prima il focus: se la tabella è sotto la finestra la pagina scorre, e la posizione va letta dopo
      await handle.focus();
      const before = (await handle.boundingBox()).y;
      await page.keyboard.press('Shift+ArrowDown');
      await page.waitForTimeout(150);
      must((await handle.boundingBox()).y > before + 40, 'la freccia sposta la tabella');
      await page.getByTestId('erd-reset').click();
      await page.waitForTimeout(150);
      await handle.blur();
    },
  });
}
