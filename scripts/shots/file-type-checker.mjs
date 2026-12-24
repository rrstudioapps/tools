// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di file-type-checker.
export default async function ({ shot }) {
  await shot('file-type-checker.png', {
    width: 1280,
    dark: false,
    path: '/file-type-checker/',
    setup: async (page) => {
      const file = (name, text) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text, 'latin1') });
      await page.locator('app-file-drop input[type=file]').setInputFiles([
        file('relazione.pdf', '%PDF-1.7\n'),
        file('foto-vacanze.jpg', 'MZ' + '\0'.repeat(62)),
      ]);
      await page.waitForFunction("document.querySelectorAll('[data-testid=ftc-row]').length === 2", null, { timeout: 5000 });
      const rows = await page.getByTestId('ftc-row').allInnerTexts();
      if (!rows[0].includes('L\'estensione .pdf corrisponde al contenuto.')) throw new Error('pdf non riconosciuto: ' + rows[0]);
      if (!rows[1].includes('Windows (PE/MZ)') || !rows[1].includes('Pericolo: è un programma')) throw new Error('eseguibile camuffato non segnalato: ' + rows[1]);
      await page.fill('#ftc-name', 'fattura.pdf.exe');
      await page.waitForFunction("document.querySelector('[data-testid=ftc-name-result]')?.textContent.includes('Doppia estensione')", null, { timeout: 5000 });
    },
  });
}
