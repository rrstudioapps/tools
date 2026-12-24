// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di font-inspector: usa il primo font di sistema trovato (su CI li installa Playwright con le dipendenze di Chromium).
import { existsSync, readFileSync } from 'node:fs';

const FONTS = [
  { path: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', family: 'DejaVu Sans' },
  { path: '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', family: 'Liberation Sans' },
  { path: '/usr/share/fonts/truetype/freefont/FreeSans.ttf', family: 'FreeSans' },
];

export default async function ({ shot, expectValue, must }) {
  await shot('font-inspector.png', {
    width: 1280,
    dark: false,
    path: '/font-inspector/',
    setup: async (page) => {
      const font = FONTS.find((f) => existsSync(f.path));
      must(font, 'nessun font TTF di sistema per la prova');
      const buffer = readFileSync(font.path);
      await page.setInputFiles('app-file-drop input[type=file]', [{ name: 'non-un-font.ttf', mimeType: 'font/ttf', buffer: Buffer.from('questo non è un font') }]);
      await expectValue(page, '[data-testid=fin-error]', 'Il file non è un font TTF, OTF, TTC, WOFF o WOFF2.', 'errore');
      await page.setInputFiles('app-file-drop input[type=file]', [{ name: 'prova.ttf', mimeType: 'font/ttf', buffer }]);
      await page.waitForSelector('[data-testid=fin-preview]');
      const info = await page.getByTestId('fin-info').innerText();
      must(info.includes(font.family) && info.includes('TTF'), 'informazioni: ' + info.slice(0, 200));
      const css = await page.getByTestId('fin-css').innerText();
      must(css.includes(`font-family: "${font.family}";`) && css.includes('format("truetype")'), 'css: ' + css);
    },
  });
}
