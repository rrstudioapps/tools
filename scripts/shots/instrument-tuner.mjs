// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di instrument-tuner: il microfono è sostituito da un oscillatore a 110 Hz (La2 della chitarra).
export default async function ({ shot, expectValue }) {
  await shot('instrument-tuner.png', {
    width: 1280,
    dark: false,
    path: '/instrument-tuner/',
    setup: async (page) => {
      await page.evaluate(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          const ctx = new AudioContext();
          await ctx.resume();
          const osc = ctx.createOscillator();
          const out = ctx.createMediaStreamDestination();
          osc.frequency.value = 110;
          osc.connect(out);
          osc.start();
          return out.stream;
        };
      });
      // toni di riferimento: il La a 432 Hz cambia le frequenze delle corde
      await page.fill('#tun-a4', '432');
      await page.locator('#tun-a4').dispatchEvent('change');
      await expectValue(page, '[data-testid=tun-tone-45]', 'La2, 108 Hz', 'La2 con A4 = 432');
      await page.fill('#tun-a4', '440');
      await page.locator('#tun-a4').dispatchEvent('change');
      await expectValue(page, '[data-testid=tun-tone-45]', 'La2, 110 Hz', 'La2 con A4 = 440');
      await expectValue(page, '[data-testid=tun-tone-40]', 'Mi2, 82,4 Hz', 'Mi2');
      const tone = page.getByTestId('tun-tone-45');
      await tone.click();
      await page.waitForSelector('[data-testid=tun-tone-45][aria-pressed=true]');
      await tone.click();
      await page.waitForSelector('[data-testid=tun-tone-45][aria-pressed=false]');
      // ascolto
      await page.getByTestId('tun-mic').click();
      await expectValue(page, '[data-testid=tun-status]', 'La2, intonata', 'nota riconosciuta');
      await expectValue(page, '[data-testid=tun-note]', 'La2', 'nota');
      await page.waitForTimeout(800);
    },
  });
}
