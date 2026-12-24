// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di asn1-viewer.
export default async function ({ shot, expectValue, must }) {
  await shot('asn1-viewer.png', {
    width: 1280,
    dark: false,
    path: '/asn1-viewer/',
    setup: async (page) => {
      await page.fill('#asn-in', '30');
      await expectValue(page, '[data-testid=asn-error]', 'Dati incompleti all’offset 1: la lunghezza dichiarata supera i byte disponibili.', 'errore');
      await page.getByTestId('asn-example').click();
      // 46 byte; SEQUENCE, AlgorithmIdentifier (3), BIT STRING con dentro SEQUENCE e due INTEGER (4)
      await expectValue(page, '[data-testid=asn-summary]', '46 byte, 8 elementi · letto come esadecimale', 'riepilogo');
      await page.getByTestId('asn-tree').getByRole('button', { name: /OBJECT IDENTIFIER/ }).click();
      await expectValue(page, '[data-testid=asn-value]', '1.2.840.113549.1.1.1 (rsaEncryption)', 'OID');
      must((await page.getByTestId('asn-tree').locator('li').count()) === 8, 'righe dell’albero');
    },
  });
}
