// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di image-to-ascii: metà nera e metà bianca (risultato noto), poi un disegno per lo screenshot.
export default async function ({ shot, expectValue }) {
  await shot('image-to-ascii.png', {
    width: 1280,
    dark: false,
    path: '/image-to-ascii/',
    setup: async (page) => {
      const load = (kind) =>
        page.evaluate(async (kind) => {
          const cv = document.createElement('canvas');
          cv.width = kind === 'halves' ? 200 : 800;
          cv.height = kind === 'halves' ? 100 : 500;
          const x = cv.getContext('2d');
          x.fillStyle = '#fff';
          x.fillRect(0, 0, cv.width, cv.height);
          if (kind === 'halves') {
            x.fillStyle = '#000';
            x.fillRect(0, 0, 100, 100);
          } else {
            const g = x.createRadialGradient(330, 190, 20, 400, 250, 220);
            g.addColorStop(0, '#ffd166');
            g.addColorStop(1, '#6a040f');
            x.fillStyle = g;
            x.beginPath();
            x.arc(400, 250, 220, 0, Math.PI * 2);
            x.fill();
          }
          const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
          const dt = new DataTransfer();
          dt.items.add(new File([blob], kind === 'halves' ? 'meta.png' : 'sfera.png', { type: 'image/png' }));
          const inp = document.querySelector('input[type=file]');
          inp.files = dt.files;
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        }, kind);
      await page.fill('#i2a-cols', '20');
      await page.locator('#i2a-cols').dispatchEvent('change');
      await load('halves');
      await expectValue(page, '[data-testid=i2a-size]', '20 colonne × 5 righe', 'griglia');
      await expectValue(page, '[data-testid=i2a-output]', Array(5).fill('@'.repeat(10)).join('\n'), 'metà scura piena');
      await page.getByTestId('i2a-invert').check();
      const right = ' '.repeat(10) + '@'.repeat(10);
      await expectValue(page, '[data-testid=i2a-output]', Array(5).fill(right).join('\n').trim(), 'invertito');
      await page.getByTestId('i2a-invert').uncheck();
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('i2a-txt').click()]);
      if (dl.suggestedFilename() !== 'meta-ascii.txt') throw new Error('nome inatteso: ' + dl.suggestedFilename());
      await load('sphere');
      await page.fill('#i2a-cols', '100');
      await page.locator('#i2a-cols').dispatchEvent('change');
      await expectValue(page, '[data-testid=i2a-size]', '100 colonne × 31 righe', 'griglia finale');
      await page.getByTestId('i2a-color').check();
      await page.waitForFunction(() => document.querySelector('[data-testid=i2a-canvas]')?.width === 700);
    },
  });
}
