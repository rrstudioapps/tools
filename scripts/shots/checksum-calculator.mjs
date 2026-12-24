// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di checksum-calculator.
export default async function ({ shot, expectValue }) {
  await shot('checksum-calculator.png', {
    width: 1280,
    dark: false,
    path: '/checksum-calculator/',
    setup: async (page) => {
      // file: stessi byte del testo, stesso CRC
      await page.setInputFiles('app-file-drop input[type=file]', { name: 'prova.txt', mimeType: 'text/plain', buffer: Buffer.from('123456789') });
      await expectValue(page, '[data-testid=cks-crc32]', 'CBF43926', 'CRC-32 del file');
      await page.getByTestId('cks-remove').click();
      // cifre di controllo
      await page.getByRole('button', { name: 'Cifre di controllo', exact: true }).click();
      await page.selectOption('#cks-algo', 'ean');
      await page.fill('#cks-number', '400638133393');
      await expectValue(page, '[data-testid=cks-full]', '4006381333931', 'EAN-13 completo');
      await page.fill('#cks-number', '12a');
      await page.waitForSelector('[data-testid=cks-number-error]');
      // somme da testo: è lo stato fotografato
      await page.getByRole('button', { name: 'Somme di controllo', exact: true }).click();
      await page.fill('#cks-in', '123456789');
      await page.fill('#cks-expected', '0xcbf43926');
      await expectValue(page, '[data-testid=cks-crc32]', 'CBF43926', 'CRC-32');
      await expectValue(page, '[data-testid=cks-cmp]', 'Coincide con: CRC-32/ISO-HDLC (zip, PNG)', 'confronto');
      await expectValue(page, '[data-testid=cks-crc64-xz]', '995DC9BBDF1939FA', 'CRC-64/XZ');
    },
  });
}
