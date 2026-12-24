// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di geo-converter.
export default async function ({ shot, expectValue }) {
  await shot('geo-converter.png', {
    width: 1280,
    dark: false,
    path: '/geo-converter/',
    setup: async (page) => {
      // coordinate
      await page.getByRole('button', { name: 'Coordinate', exact: true }).click();
      await page.fill('#gcv-coord', '43.642567, -79.387139');
      await expectValue(page, '[data-testid=gcv-fmt-utm]', '17T 630084 4833439');
      await expectValue(page, '[data-testid=gcv-fmt-dms]', `43° 38' 33.24" N, 79° 23' 13.70" W`);
      // file
      await page.getByRole('button', { name: 'File', exact: true }).click();
      await page.fill(
        '#gcv-input',
        'lat,lon,ele,name\n45.4642,9.1900,120,Milano\n45.0703,7.6869,239,Torino\n44.4056,8.9463,20,Genova',
      );
      await expectValue(page, '[data-testid=gcv-count-points]', 'Punti singoli: 3');
      await expectValue(page, '[data-testid=gcv-from]', 'Formato riconosciuto: CSV');
      await page.check('[data-testid=gcv-track]');
      await expectValue(page, '[data-testid=gcv-count-tracks]', 'Tracce: 1');
      await page.selectOption('#gcv-to', 'gpx');
      await page.waitForFunction(`(document.querySelector('[data-testid=gcv-output]')?.textContent ?? '').includes('<trkpt lat="45.4642" lon="9.19">')`, null, { timeout: 5000 });
    },
  });
}
