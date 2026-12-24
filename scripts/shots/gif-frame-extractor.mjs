// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di gif-frame-extractor: GIF di quattro fotogrammi 64×48 generata qui, scelta ogni 2 e download dello ZIP.

/** GIF con LZW non compresso: un codice di azzeramento ogni due pixel tiene i codici a 3 bit. */
function sampleGif() {
  const le = (v) => [v & 255, v >> 8];
  const out = [...Buffer.from('GIF89a'), ...le(64), ...le(48), 0x81, 0, 0, 240, 240, 240, 230, 57, 70, 42, 157, 143, 29, 53, 87];
  out.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0);
  for (let f = 0; f < 4; f++) {
    out.push(0x21, 0xf9, 4, 4, ...le(20 + f * 10), 0, 0, 0x2c, ...le(0), ...le(0), ...le(64), ...le(48), 0);
    const codes = [];
    for (let y = 0; y < 48; y++) {
      for (let x = 0; x < 64; x++) {
        const inside = (x - 10 - f * 15) ** 2 + (y - 24) ** 2 < 100;
        if (x % 2 === 0) codes.push(4);
        codes.push(inside ? 1 + (f % 3) : 0);
      }
    }
    codes.push(5);
    const data = [];
    let bits = 0;
    let n = 0;
    for (const c of codes) {
      bits |= c << n;
      n += 3;
      while (n >= 8) {
        data.push(bits & 255);
        bits >>= 8;
        n -= 8;
      }
    }
    if (n) data.push(bits);
    out.push(2);
    for (let i = 0; i < data.length; i += 255) {
      const part = data.slice(i, i + 255);
      out.push(part.length, ...part);
    }
    out.push(0);
  }
  out.push(0x3b);
  return Buffer.from(out);
}

export default async function ({ shot, expectValue }) {
  await shot('gif-frame-extractor.png', {
    width: 1280,
    dark: false,
    path: '/gif-frame-extractor/',
    setup: async (page) => {
      await page.locator('app-file-drop input[type=file]').setInputFiles({ name: 'palla.gif', mimeType: 'image/gif', buffer: sampleGif() });
      // durate 20, 30, 40, 50 centesimi: 1,4 secondi
      await expectValue(page, '[data-testid=gfe-info]', 'Misure 64×48 px. Fotogrammi: 4. Durata di un giro: 1,4 secondi. Ripetizione: all\'infinito.', 'informazioni');
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=gfe-frames] img').length === 4);
      await expectValue(page, '[data-testid=gfe-frame-time]', 'Inizio 0 ms, durata 200 ms', 'tempo del primo fotogramma');
      // 4 colonne: 4 × 64 + 3 × 4
      await expectValue(page, '[data-testid=gfe-sheet-size]', 'Foglio di 268×48 px.', 'misure del foglio');
      await page.getByTestId('gfe-step').fill('2');
      await expectValue(page, '[data-testid=gfe-sheet-size]', 'Foglio di 132×48 px.', 'foglio con un fotogramma ogni 2');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('gfe-zip').click()]);
      if (dl.suggestedFilename() !== 'palla-fotogrammi.zip') throw new Error('nome ZIP inatteso: ' + dl.suggestedFilename());
      await expectValue(page, '[data-testid=gfe-status]', 'Creato palla-fotogrammi.zip.', 'stato dopo lo ZIP');
    },
  });
}
