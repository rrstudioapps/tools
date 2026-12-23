// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di hex-viewer.
export default async function ({ shot, expectValue }) {
  await shot('hex-viewer.png', {
    width: 1280,
    dark: false,
    path: '/hex-viewer/',
    setup: async (page) => {
      const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      const head = [0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 0x20, 0, 0, 0, 0x10, 8, 6, 0, 0, 0, 1, 2, 3, 4];
      const rest = Array.from({ length: 135 }, (_, i) => 0x41 + (i % 26));
      await page.setInputFiles('input[type=file]', { name: 'esempio.png', mimeType: 'image/png', buffer: Buffer.from([...sig, ...head, ...rest]) });
      await page.waitForSelector('[data-testid=hxv-grid]');
      await expectValue(page, '[data-testid=hxv-type] strong', 'PNG', 'tipo di file');
      // ricerca di IHDR in esadecimale
      await page.fill('#hxv-search', '49 48 44 52');
      await page.getByTestId('hxv-next').click();
      await page.waitForFunction(() => /0x0000000C/.test(document.querySelector('[data-testid=hxv-status]')?.textContent ?? ''));
      // ricerca che non trova nulla e testo non valido
      await page.fill('#hxv-search', 'zz');
      await page.getByTestId('hxv-next').click();
      await page.waitForSelector('[data-testid=hxv-search-error]');
      // vai a offset e selezione da tastiera dei 4 byte della larghezza
      await page.fill('#hxv-goto', '0x10');
      await page.getByTestId('hxv-goto-go').click();
      await page.waitForFunction(() => /0x00000010/.test(document.querySelector('[data-testid=hxv-status]')?.textContent ?? ''));
      await page.click('#hxv-c-16');
      for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowRight');
      await expectValue(page, '[data-id=u32be]', '32', 'uint32 BE della selezione');
      await expectValue(page, '[data-id=u32le]', '536870912', 'uint32 LE della selezione');
      await page.waitForTimeout(200);
    },
  });
}
