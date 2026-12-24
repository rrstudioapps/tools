// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di image-add-text: foto generata 1200×800, stile meme, spostamento da tastiera e download.
export default async function ({ shot, expectValue }) {
  await shot('image-add-text.png', {
    width: 1280,
    dark: false,
    path: '/image-add-text/',
    setup: async (page) => {
      await page.evaluate(async () => {
        const cv = document.createElement('canvas');
        cv.width = 1200;
        cv.height = 800;
        const x = cv.getContext('2d');
        const g = x.createLinearGradient(0, 0, 0, 800);
        g.addColorStop(0, '#457b9d');
        g.addColorStop(1, '#f4a261');
        x.fillStyle = g;
        x.fillRect(0, 0, 1200, 800);
        x.fillStyle = '#264653';
        x.beginPath();
        x.moveTo(0, 800);
        x.lineTo(420, 330);
        x.lineTo(700, 620);
        x.lineTo(900, 440);
        x.lineTo(1200, 800);
        x.fill();
        const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
        const dt = new DataTransfer();
        dt.items.add(new File([blob], 'montagne.png', { type: 'image/png' }));
        const inp = document.querySelector('input[type=file]');
        inp.files = dt.files;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await expectValue(page, '[data-testid=iat-source]', 'montagne.png · 1200×800 px', 'file caricato');
      await expectValue(page, '[data-testid=iat-text]', 'Il tuo testo', 'testo iniziale');
      await page.getByTestId('iat-meme').click();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=iat-box]').length === 2);
      await page.fill('#iat-text', 'Quando la build passa');
      const box = page.getByTestId('iat-box').first();
      const top = () => box.evaluate((el) => parseFloat(el.style.top));
      const before = await top();
      await box.press('Shift+ArrowDown');
      await page.waitForFunction((prev) => parseFloat(document.querySelector('[data-testid=iat-box]').style.top) !== prev, before, { timeout: 5000 }).catch(() => {});
      const after = await top();
      if (Math.abs(after - before - 5) > 0.01) throw new Error(`spostamento da tastiera: da ${before} a ${after}`);
      await box.press('Shift+ArrowUp');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('iat-download').click()]);
      if (dl.suggestedFilename() !== 'montagne-testo.png') throw new Error('nome inatteso: ' + dl.suggestedFilename());
      await expectValue(page, '[data-testid=iat-status]', 'Scaricata montagne-testo.png (1200×800 px).', 'stato dopo il download');
    },
  });
}
