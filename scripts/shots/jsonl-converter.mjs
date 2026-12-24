// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di jsonl-converter.
export default async function ({ shot, expectValue }) {
  await shot('jsonl-converter.png', {
    width: 1280,
    dark: false,
    path: '/jsonl-converter/',
    setup: async (page) => {
      await page.fill('#jnl-input', '{"id":1,"nome":"Anna","citta":{"sigla":"TO"}}\n{"id":2,"nome":"Luca",}\n{"id":9007199254740993,"nome":"Sara"}');
      await expectValue(page, '[data-testid=jnl-summary]', 'Formato letto: JSONL. Record: 2. Errori: 1.', 'riepilogo');
      const errors = await page.getByTestId('jnl-line-errors').innerText();
      if (!/Riga 2.*virgola di troppo/.test(errors)) throw new Error('errore di riga inatteso: ' + errors);
      const json = await page.getByTestId('jnl-output').innerText();
      if (!json.includes('"id": 9007199254740993')) throw new Error('intero grande alterato: ' + json);
      await page.getByRole('button', { name: 'CSV', exact: true }).click();
      await page.waitForFunction(() => (document.querySelector('[data-testid=jnl-output]')?.textContent ?? '').startsWith('id,nome,citta.sigla'), null, { timeout: 5000 }).catch(() => { throw new Error('CSV atteso assente'); });
      await page.waitForTimeout(200);
    },
  });
}
