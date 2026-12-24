// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di decision-matrix: due case, il prezzo (meno è meglio) e lo spazio.
export default async function ({ shot, expectValue }) {
  await shot('decision-matrix.png', {
    width: 1280,
    dark: false,
    path: '/decision-matrix/',
    setup: async (page) => {
      await page.fill('#dcm-opt-0', 'Casa in centro');
      await page.fill('#dcm-opt-1', 'Casa in periferia');
      await page.fill('#dcm-crit-0', 'Prezzo');
      await page.check('#dcm-low-0');
      await page.fill('#dcm-crit-1', 'Spazio');
      await page.fill('#dcm-w-1', '3');
      await page.fill('#dcm-s-0-0', '8');
      await page.fill('#dcm-s-0-1', '4');
      await page.fill('#dcm-s-1-0', '9');
      await page.fill('#dcm-s-1-1', '5');
      await expectValue(page, '[data-testid=dcm-headline]', 'Primo posto: Casa in periferia, 5,63 su 10.', 'classifica');
      const sens = await page.getByTestId('dcm-sens').innerText();
      for (const text of ['Prezzo: con un peso sotto 3 (ora 5) va in testa Casa in centro.', 'Spazio: con un peso oltre 5 (ora 3) va in testa Casa in centro.']) {
        if (!sens.includes(text)) throw new Error('sensibilità: ' + sens);
      }
    },
  });
}
