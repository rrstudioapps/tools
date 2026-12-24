// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di metronome.
export default async function ({ shot, expectValue }) {
  await shot('metronome.png', {
    width: 1280,
    dark: false,
    path: '/metronome/',
    setup: async (page) => {
      await page.fill('#mtn-bpm', '500');
      await page.locator('#mtn-bpm').blur();
      await expectValue(page, '#mtn-bpm', '300', 'BPM limitati');
      await page.fill('#mtn-bpm', '132');
      await page.locator('#mtn-bpm').blur();
      await page.getByRole('button', { name: '+5 BPM', exact: true }).click();
      await expectValue(page, '#mtn-bpm', '137', 'passo di 5');
      await page.selectOption('#mtn-beats', '6');
      await page.selectOption('#mtn-sub', '2');
      // il quarto battito: normale → muto → forte
      await page.getByTestId('mtn-beat-3').click();
      await page.getByTestId('mtn-beat-3').click();
      await expectValue(page, '[data-testid=mtn-beat-3] .name', 'forte', 'accento');
      await page.getByTestId('mtn-toggle').click();
      await expectValue(page, '[data-testid=mtn-toggle]', 'Ferma', 'avviato');
      await page.waitForSelector('.beat.on');
      await page.getByTestId('mtn-toggle').click();
      await expectValue(page, '[data-testid=mtn-toggle]', 'Avvia', 'fermato');
      await page.waitForTimeout(200);
    },
  });
}
