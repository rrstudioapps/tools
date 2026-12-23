// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di webcam-photo.
export default async function ({ shot }) {
  await shot('webcam-photo.png', {
      width: 1280,
      dark: false,
      path: '/webcam-photo/',
      setup: async (page) => {
        // fotocamera finta: lo stream viene da un canvas animato (deterministico, niente hardware)
        await page.evaluate(() => {
          const c = document.createElement('canvas');
          c.width = 640;
          c.height = 360;
          const ctx = c.getContext('2d');
          let t = 0;
          const draw = () => {
            ctx.fillStyle = '#1d4ed8';
            ctx.fillRect(0, 0, 640, 360);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 56px sans-serif';
            ctx.fillText('CAM', 250, 200);
            ctx.fillRect(20 + (t++ % 2) * 2, 20, 60, 60);
            requestAnimationFrame(draw);
          };
          draw();
          const stream = c.captureStream(15);
          const md = {
            getUserMedia: async () => stream,
            enumerateDevices: async () => [
              { kind: 'videoinput', deviceId: 'a', label: 'Fotocamera di prova A' },
              { kind: 'videoinput', deviceId: 'b', label: 'Fotocamera di prova B' },
            ],
          };
          Object.defineProperty(navigator, 'mediaDevices', { value: md, configurable: true });
        });
        const shots = () => page.locator('[data-testid=cam-shot]').count();
        await page.getByTestId('cam-start').click();
        await page.waitForSelector('[data-testid=cam-shoot]');
        await page.waitForFunction(() => (document.querySelector('[data-testid=cam-video]')?.videoWidth ?? 0) > 0);
        // scatto immediato
        await page.getByTestId('cam-shoot').click();
        await page.waitForFunction(() => document.querySelectorAll('[data-testid=cam-shot]').length === 1);
        // timer di 3 secondi: compare il conto, poi la seconda foto (JPG)
        await page.getByRole('button', { name: '3 s', exact: true }).click();
        await page.getByRole('button', { name: 'JPG', exact: true }).click();
        await page.getByTestId('cam-shoot').click();
        await page.waitForSelector('[data-testid=cam-count]');
        await page.waitForFunction(() => document.querySelectorAll('[data-testid=cam-shot]').length === 2, null, { timeout: 8000 });
        if ((await shots()) !== 2) throw new Error('attese 2 foto in galleria, trovate ' + (await shots()));
        const names = await page.locator('[data-testid=cam-shot] .name').allInnerTexts();
        if (names.join(',') !== 'webcam-002.jpg,webcam-001.png') throw new Error('nomi in galleria: ' + names.join(','));
        // ZIP con tutte le foto
        const [zipDl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('cam-zip').click()]);
        if (zipDl.suggestedFilename() !== 'webcam-photos.zip') throw new Error('nome dello ZIP: ' + zipDl.suggestedFilename());
        await page.getByRole('button', { name: 'Subito', exact: true }).click();
        await page.waitForTimeout(250);
      },
    });
}
