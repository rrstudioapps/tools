// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di proportion-calculator.
export default async function ({ shot, expectValue }) {
  await shot('proportion-calculator.png', {
    width: 1280,
    dark: false,
    path: '/proportion-calculator/',
    setup: async (page) => {
      const result = '[data-testid=prp-result]';
      await expectValue(page, result, '15', 'proporzione iniziale');
      await page.getByRole('button', { name: 'Regola del tre', exact: true }).click();
      await expectValue(page, result, '20', 'regola del tre diretta');
      await page.getByTestId('prp-inverse').check();
      await expectValue(page, result, '7,2', 'regola del tre inversa');
      await page.getByRole('button', { name: 'Composta', exact: true }).click();
      await expectValue(page, result, '12', 'regola composta');
      await page.getByRole('button', { name: 'Riparto', exact: true }).click();
      await expectValue(page, '[data-testid=prp-sum]', '1.000,00', 'somma delle parti');
      const rows = await page.getByTestId('prp-row').allInnerTexts();
      if (rows.length !== 3 || !rows[0].includes('200,00') || !rows[2].includes('500,00')) throw new Error('riparto inatteso: ' + rows.join(' | '));
      await page.fill('#prp-total', '100');
      await page.fill('#prp-list', 'Anna 1\nBruno 1\nCarla 1');
      await page.waitForFunction(() => document.querySelector('[data-testid=prp-row]')?.textContent?.includes('33,34'));
      await page.waitForTimeout(200);
    },
  });
}
