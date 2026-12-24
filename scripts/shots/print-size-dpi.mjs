// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di print-size-dpi: errori, stampa → pixel, lettura di un'immagine.
import { crc32, deflateSync } from 'node:zlib';

/** PNG in scala di grigi delle misure date, generato al volo. */
function png(width, height) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  const rows = Buffer.alloc((width + 1) * height);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

export default async function ({ shot, expectValue }) {
  await shot('print-size-dpi.png', {
    width: 1280,
    dark: false,
    path: '/print-size-dpi/',
    setup: async (page) => {
      await expectValue(page, '[data-testid=dpi-main]', '50,8 × 33,9 cm');
      await page.fill('#dpi-pxw', '0');
      await page.waitForSelector('[data-testid=dpi-error]');
      await page.getByRole('button', { name: 'Da stampa a pixel', exact: true }).click();
      await page.fill('#dpi-w', '21');
      await page.fill('#dpi-h', '29,7');
      await expectValue(page, '[data-testid=dpi-main]', '2.480 × 3.508 px');
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: png(4000, 3000) });
      await expectValue(page, '[data-testid=dpi-file]', 'Letta «foto.png»: 4000 × 3000 pixel.');
      await expectValue(page, '[data-testid=dpi-main]', '33,9 × 25,4 cm');
      await expectValue(page, '[data-testid=dpi-details]', '12 megapixel · proporzioni 4:3');
      await expectValue(page, '[data-testid=dpi-acuity]', 'Punti non più distinguibili da 29 cm');
    },
  });
}
