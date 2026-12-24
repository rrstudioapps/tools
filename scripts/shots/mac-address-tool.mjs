// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
export default async function ({ shot, expectValue }) {
  await shot('mac-address-tool.png', {
    width: 1280,
    dark: false,
    path: '/mac-address-tool/',
    setup: async (page) => {
      await page.fill('#mac-in', '34-56-78-9a-bc-de');
      await expectValue(page, '[data-testid=mac-out-colon]', '34:56:78:9A:BC:DE', 'formato con due punti');
      await expectValue(page, '[data-testid=mac-out-dot]', '3456.789A.BCDE', 'formato Cisco');
      await expectValue(page, '[data-testid=mac-eui64]', '36:56:78:FF:FE:9A:BC:DE', 'EUI-64');
      await expectValue(page, '[data-testid=mac-linklocal]', 'fe80::3656:78ff:fe9a:bcde', 'link-local');
      await expectValue(page, '[data-testid=mac-ig]', 'Unicast: una sola interfaccia', 'bit I/G');
      // generatore: con un prefisso non locale compare l'errore
      await page.fill('#mac-prefix', '00:1A');
      await page.getByTestId('mac-go').click();
      await expectValue(page, '[data-testid=mac-gen-error]', 'Il prefisso non è locale: il secondo carattere deve essere 2, 6, A o E.', 'errore prefisso');
      // 5 byte fissi e un solo indirizzo lasciano casuale solo l'ultimo: per la schermata si toglie la lista
      await page.fill('#mac-count', '1');
      await page.fill('#mac-prefix', '02:00:00:00:00');
      await page.getByTestId('mac-go').click();
      await page.waitForFunction(() => /^02:00:00:00:00:[0-9A-F]{2}$/.test(document.querySelector('[data-testid=mac-list]')?.textContent?.trim() ?? ''));
      await page.getByRole('button', { name: 'Cancella', exact: true }).click();
      await page.fill('#mac-in', '34:56:78:9A:BC:DE');
      await expectValue(page, '[data-testid=mac-linklocal]', 'fe80::3656:78ff:fe9a:bcde', 'link-local finale');
    },
  });
}
