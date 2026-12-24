// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di gpx-analyzer: traccia sintetica lungo il parallelo 45°, un punto ogni 20 s.
export default async function ({ shot, expectValue }) {
  await shot('gpx-analyzer.png', {
    width: 1280,
    dark: false,
    path: '/gpx-analyzer/',
    setup: async (page) => {
      const points = Array.from({ length: 101 }, (_, i) => {
        const lat = (45 + 0.004 * Math.sin(i / 12)).toFixed(6);
        const lon = (9 + i * 0.001).toFixed(6);
        const ele = (200 + 60 * Math.sin((i / 100) * Math.PI)).toFixed(1);
        const time = new Date(Date.UTC(2026, 4, 1, 8, 0, i * 20)).toISOString();
        return `<trkpt lat="${lat}" lon="${lon}"><ele>${ele}</ele><time>${time}</time></trkpt>`;
      }).join('');
      await page.setInputFiles('app-file-drop input[type=file]', {
        name: 'giro.gpx',
        mimeType: 'application/gpx+xml',
        buffer: Buffer.from(`<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Giro</name><trkseg>${points}</trkseg></trk></gpx>`),
      });
      await expectValue(page, '[data-testid=gpa-points]', 'Punti: 101 · segmenti: 1');
      // 100 intervalli di 20 s, tutti in movimento
      await expectValue(page, '[data-testid=gpa-totalTime]', '33:20');
      await expectValue(page, '[data-testid=gpa-movingTime]', '33:20');
      await page.selectOption('#gpa-trim', '500');
      await page.waitForFunction(`/Punti: 101 → \\d{2} /.test(document.querySelector('[data-testid=gpa-export-info]')?.textContent ?? '')`, null, { timeout: 5000 });
    },
  });
}
