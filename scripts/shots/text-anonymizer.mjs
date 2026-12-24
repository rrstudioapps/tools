// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di text-anonymizer.
export default async function ({ shot, expectValue }) {
  await shot('text-anonymizer.png', {
    width: 1280,
    dark: false,
    path: '/text-anonymizer/',
    setup: async (page) => {
      const text = 'Buongiorno, sono Mario Rossi (CF RSSMRA85T10A562S). Scrivetemi a mario.rossi@example.com o chiamate il +39 333 1234567. IBAN IT60 X054 2811 1010 0000 0123 456.';
      const expected = 'Buongiorno, sono [PAROLA_1] (CF [CF_1]). Scrivetemi a [EMAIL_1] o chiamate il [TEL_1]. IBAN [IBAN_1].';
      await page.fill('#anz-text', text);
      await page.fill('#anz-words', 'Mario Rossi');
      await expectValue(page, '[data-testid=anz-summary]', 'Sostituzioni: 5. Valori diversi: 5.', 'riepilogo');
      const out = await page.getByTestId('anz-out').inputValue();
      if (out !== expected) throw new Error('testo anonimizzato inatteso: ' + out);
      // ripristino con la mappa della pagina
      await page.getByRole('button', { name: 'Ripristina', exact: true }).click();
      await page.fill('#anz-answer', expected);
      await expectValue(page, '[data-testid=anz-restore-summary]', 'Segnaposto ripristinati: 5.', 'ripristino');
      const back = await page.getByTestId('anz-restored').inputValue();
      if (back !== text) throw new Error('testo ripristinato inatteso: ' + back);
      await page.getByRole('button', { name: 'Anonimizza', exact: true }).click();
      await page.waitForTimeout(200);
    },
  });
}
