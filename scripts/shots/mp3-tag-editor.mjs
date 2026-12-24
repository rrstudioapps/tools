// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { Buffer } from 'node:buffer';

/** MP3 finto: un tag ID3v2.3 con titolo e artista, poi un frame MPEG vuoto. */
function mp3(title, artist) {
  const frame = (id, text) => {
    const data = Buffer.concat([Buffer.from([0]), Buffer.from(text, 'latin1')]);
    const head = Buffer.alloc(10);
    head.write(id);
    head.writeUInt32BE(data.length, 4);
    return Buffer.concat([head, data]);
  };
  const body = Buffer.concat([frame('TIT2', title), frame('TPE1', artist)]);
  const head = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, (body.length >> 7) & 127, body.length & 127]);
  return Buffer.concat([head, body, Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413)]);
}

export default async function ({ shot, expectValue }) {
  await shot('mp3-tag-editor.png', {
    width: 1280,
    dark: false,
    path: '/mp3-tag-editor/',
    setup: async (page) => {
      await page.setInputFiles('app-file-drop input[type=file]', [
        { name: 'brano-a.mp3', mimeType: 'audio/mpeg', buffer: mp3('Alba', 'Quartetto Nord') },
        { name: 'brano-b.mp3', mimeType: 'audio/mpeg', buffer: mp3('Tramonto', 'Quartetto Nord') },
      ]);
      await expectValue(page, '[data-testid=m3t-title]', 'Alba', 'titolo letto');
      await page.fill('[data-testid=m3t-album]', 'Ore di luce');
      await page.getByTestId('m3t-apply-all').click();
      await page.getByTestId('m3t-number').click();
      await page.fill('[data-testid=m3t-template]', '{track} - {title}');
      await expectValue(page, '[data-testid=m3t-preview]', 'Nome del file selezionato: 01 - Alba.mp3', 'nome del file');
      await expectValue(page, '[data-testid=m3t-track]', '1/2', 'traccia');
    },
  });
}
