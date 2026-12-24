// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di image-split: immagine 1000×1000 generata, griglia 3×3 e download dello ZIP.
export default async function ({ shot, expectValue }) {
  await shot('image-split.png', {
    width: 1280,
    dark: false,
    path: '/image-split/',
    setup: async (page) => {
      await page.evaluate(async () => {
        const cv = document.createElement('canvas');
        cv.width = 1000;
        cv.height = 1000;
        const x = cv.getContext('2d');
        const g = x.createLinearGradient(0, 0, 1000, 1000);
        g.addColorStop(0, '#1d3557');
        g.addColorStop(1, '#e9c46a');
        x.fillStyle = g;
        x.fillRect(0, 0, 1000, 1000);
        x.fillStyle = '#e63946';
        x.beginPath();
        x.arc(500, 500, 300, 0, Math.PI * 2);
        x.fill();
        const blob = await new Promise((r) => cv.toBlob(r, 'image/png'));
        const dt = new DataTransfer();
        dt.items.add(new File([blob], 'tramonto.png', { type: 'image/png' }));
        const inp = document.querySelector('input[type=file]');
        inp.files = dt.files;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      });
      await expectValue(page, '[data-testid=isp-summary]', 'Riquadri: 9 (colonne 3, righe 3), ciascuno di 333–334×333–334 px.', 'riepilogo 3×3');
      await page.getByTestId('isp-profile-2').click();
      await expectValue(page, '[data-testid=isp-summary]', 'Riquadri: 6 (colonne 3, righe 2), ciascuno di 333–334×500 px.', 'preset 3×2');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('isp-zip').click()]);
      if (dl.suggestedFilename() !== 'tramonto-riquadri.zip') throw new Error('nome ZIP inatteso: ' + dl.suggestedFilename());
      await expectValue(page, '[data-testid=isp-status]', 'Creato tramonto-riquadri.zip. Riquadri: 6.', 'stato dopo lo ZIP');
    },
  });
}
