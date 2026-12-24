// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di speed-reader.
export default async function ({ shot, expectValue }) {
  await shot('speed-reader.png', {
    width: 1280,
    dark: false,
    path: '/speed-reader/',
    setup: async (page) => {
      await page.fill('#spr-text', 'La lettura veloce mostra una parola alla volta. Gli occhi restano fermi.');
      // 12 parole; la seconda frase comincia da «Gli», la nona
      await expectValue(page, '[data-testid=spr-count]', 'Parola 1 di 12', 'conteggio');
      await page.getByTestId('spr-next').click();
      await expectValue(page, '[data-testid=spr-word]', 'lettura', 'seconda parola');
      await page.getByTestId('spr-next-sentence').click();
      await expectValue(page, '[data-testid=spr-word]', 'Gli', 'seconda frase');
      await expectValue(page, '[data-testid=spr-count]', 'Parola 9 di 12', 'posizione');
    },
  });
}
