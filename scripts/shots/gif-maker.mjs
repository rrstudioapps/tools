// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di gif-maker: tre immagini, inversione dell'ordine, durata propria, creazione e controllo del file scaricato.
export default async function ({ shot, expectValue }) {
  await shot('gif-maker.png', {
    width: 1280,
    dark: false,
    path: '/gif-maker/',
    setup: async (page) => {
      const files = await page.evaluate(() =>
        ['#2e6e9e', '#c0504d', '#5b8c3e'].map((color, i) => {
          const c = document.createElement('canvas');
          c.width = 640;
          c.height = 400;
          const x = c.getContext('2d');
          x.fillStyle = color;
          x.fillRect(0, 0, 640, 400);
          x.fillStyle = '#fff';
          x.beginPath();
          x.arc(160 + i * 160, 200, 80, 0, Math.PI * 2);
          x.fill();
          return c.toDataURL('image/png').split(',')[1];
        }),
      );
      await page.locator('app-file-drop input[type=file]').setInputFiles(files.map((b, i) => ({ name: `passo-${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(b, 'base64') })));
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=gfm-name]').length === 3);
      await expectValue(page, '[data-testid=gfm-width]', '480', 'larghezza proposta');
      await expectValue(page, '[data-testid=gfm-height]', '300', 'altezza proposta');
      await page.getByTestId('gfm-reverse').click();
      await expectValue(page, '[data-testid=gfm-name]', '1. passo-3.png', 'primo dopo l\'inversione');
      await page.getByTestId('gfm-reverse').click();
      // la lista si ridisegna: scrivere mentre le righe si spostano farebbe perdere il fuoco al campo
      await expectValue(page, '[data-testid=gfm-name]', '1. passo-1.png', 'primo dopo la seconda inversione');
      await page.getByTestId('gfm-frame-delay').nth(2).fill('1200');
      await expectValue(page, '[data-testid=gfm-duration]', 'Fotogrammi: 3. Durata di un giro: 2,2 secondi.', 'durata');
      await page.getByTestId('gfm-create').click();
      await page.getByTestId('gfm-preview').waitFor();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('gfm-download').click()]);
      if (dl.suggestedFilename() !== 'animazione.gif') throw new Error('nome: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const gif = Buffer.concat(chunks);
      if (gif.toString('latin1', 0, 6) !== 'GIF89a' || gif.readUInt16LE(6) !== 480 || gif.readUInt16LE(8) !== 300) throw new Error('intestazione GIF');
      if (!gif.includes('NETSCAPE2.0') || gif[gif.length - 1] !== 0x3b) throw new Error('GIF incompleta');
      await page.waitForTimeout(300);
    },
  });
}
