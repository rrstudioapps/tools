// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** JPEG minimo senza EXIF: JFIF, inizio dei dati e fine. */
const jpeg = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0x12, 0x34, 0xff, 0xd9]);

export default async function ({ shot, expectValue, must }) {
  await shot('photo-date-changer.png', {
    width: 1280,
    dark: false,
    path: '/photo-date-changer/',
    setup: async (page) => {
      await page.setInputFiles('app-photo-date-changer input[type=file]', [
        { name: 'IMG_20240315_102201.jpg', mimeType: 'image/jpeg', buffer: jpeg() },
        { name: 'IMG-20240316-WA0007.jpg', mimeType: 'image/jpeg', buffer: jpeg() },
        { name: 'vacanze.jpg', mimeType: 'image/jpeg', buffer: jpeg() },
      ]);
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=pdc-row]').length === 3);
      await page.getByRole('button', { name: 'Dal nome del file', exact: true }).click();
      const news = page.getByTestId('pdc-new');
      await expectValue(page, '[data-testid=pdc-row]:nth-child(1) [data-testid=pdc-new]', '2024-03-15 10:22:01', 'data dal nome');
      await expectValue(page, '[data-testid=pdc-row]:nth-child(2) [data-testid=pdc-new]', '2024-03-16 12:00:00', 'data senza ora');
      must(/saltata/.test(await news.nth(2).innerText()), 'la foto senza data nel nome va saltata');
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pdc-apply').click()]);
      must(download.suggestedFilename() === 'foto-con-nuova-data.zip', 'nome dello ZIP inatteso');
      await expectValue(page, '[data-testid=pdc-status]', 'Foto modificate: 2. Saltate: 1.', 'riepilogo');
    },
  });
}
