// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di photo-collage.
export default async function ({ shot, expectValue }) {
  await shot('photo-collage.png', {
    width: 1280,
    dark: false,
    path: '/photo-collage/',
    setup: async (page) => {
      await page.evaluate(async () => {
        const dt = new DataTransfer();
        const colors = ['#e63946', '#2a9d8f', '#e9c46a', '#457b9d'];
        for (let i = 0; i < colors.length; i++) {
          const cv = document.createElement('canvas');
          cv.width = 800;
          cv.height = 600;
          const x = cv.getContext('2d');
          x.fillStyle = colors[i];
          x.fillRect(0, 0, 800, 600);
          x.fillStyle = '#ffffff';
          x.font = 'bold 200px sans-serif';
          x.fillText(String(i + 1), 330, 360);
          const b = await new Promise((r) => cv.toBlob(r, 'image/png'));
          dt.items.add(new File([b], 'foto-' + (i + 1) + '.png', { type: 'image/png' }));
        }
        const inp = document.querySelector('input[type=file]');
        inp.files = dt.files;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=pcol-list] li').length === 4);
      const pixel = (px, py) => page.evaluate(([x, y]) => {
        const c = document.querySelector('[data-testid=pcol-preview]');
        const d = c.getContext('2d').getImageData(x, y, 1, 1).data;
        return [d[0], d[1], d[2]];
      }, [px, py]);
      const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 6);
      // griglia 2x2: in alto a sinistra la foto 1 (rossa)
      await page.waitForFunction(() => { const c = document.querySelector('[data-testid=pcol-preview]'); return c && c.width === 900; });
      let p = await pixel(60, 60);
      if (!near(p, [230, 57, 70])) throw new Error('prima cella non rossa: ' + p);
      // sposta su la seconda foto: ora la prima cella diventa verde
      await page.getByTestId('pcol-up').nth(1).click();
      await page.waitForFunction(() => document.querySelector('[data-testid=pcol-list] li .fname').textContent.trim() === 'foto-2.png');
      await page.waitForFunction(() => { const c = document.querySelector('[data-testid=pcol-preview]'); const d = c.getContext('2d').getImageData(60, 60, 1, 1).data; return Math.abs(d[0] - 42) < 6 && Math.abs(d[1] - 157) < 6; });
      // proporzione 4:5 e angoli arrotondati
      await page.getByRole('button', { name: '4:5', exact: true }).click();
      await page.waitForFunction(() => { const c = document.querySelector('[data-testid=pcol-preview]'); return c.width === 720 && c.height === 900; });
      await page.fill('#pcol-radius', '8');
      await page.fill('#pcol-bg', '#222222');
      await expectValue(page, '[data-testid=pcol-dims]', '1638 × 2048', 'dimensioni di esportazione');
      // rimuove una foto: restano 3 e compare il layout «1 grande + altre»
      await page.getByTestId('pcol-remove').nth(3).click();
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=pcol-list] li').length === 3);
      await page.getByRole('button', { name: '1 grande + altre', exact: true }).click();
      await page.waitForTimeout(200);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pcol-download').click()]);
      if (dl.suggestedFilename() !== 'collage.png') throw new Error('nome file inatteso: ' + dl.suggestedFilename());
      await page.waitForFunction(() => /Collage scaricato/.test(document.querySelector('[data-testid=pcol-status]').textContent));
      await page.waitForTimeout(200);
    },
  });
}
