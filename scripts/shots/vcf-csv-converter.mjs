// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di vcf-csv-converter: vCard → CSV, poi CSV → vCard con doppioni.
export default async function ({ shot, expectValue }) {
  await shot('vcf-csv-converter.png', {
    width: 1280,
    dark: false,
    path: '/vcf-csv-converter/',
    setup: async (page) => {
      await page.fill('#v2c-in', 'BEGIN:VCARD\nVERSION:3.0\nN:Rossi;Ada;;;\nFN:Ada Rossi\nTEL;TYPE=CELL:+39 333 1234567\nEND:VCARD\n');
      await page.getByTestId('v2c-open').click();
      await expectValue(page, '[data-testid=v2c-summary]', 'File vCard. Contatti: 1.', 'vcf');
      await page.getByTestId('v2c-clear').click();
      await page.fill(
        '#v2c-in',
        'Nome,Cognome,Telefono cellulare,Indirizzo posta elettronica,Azienda\nAda,Rossi,+39 333 1234567,ada@example.com,Studio Rossi\nBruno,Bianchi,347 7654321,bruno@example.com,\nRossi,Ada,333 1234567,,\n',
      );
      await page.getByTestId('v2c-open').click();
      await expectValue(page, '[data-testid=v2c-summary]', 'File CSV. Contatti: 3.', 'csv');
      await page.getByTestId('v2c-merge').check();
      await expectValue(page, '[data-testid=v2c-summary]', 'File CSV. Contatti: 2.', 'doppioni');
      await page.waitForTimeout(200);
    },
  });
}
