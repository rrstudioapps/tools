// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di typing-test.
export default async function ({ shot, expectValue }) {
  await shot('typing-test.png', {
    width: 1280,
    dark: false,
    path: '/typing-test/',
    setup: async (page) => {
      // orologio fermo: il tempo della prova avanza solo con runFor, così il risultato è sempre lo stesso
      await page.clock.install({ time: new Date('2026-12-07T10:00:00Z') });
      await page.clock.pauseAt(new Date('2026-12-07T10:00:01Z'));
      await page.getByRole('button', { name: 'Testo mio', exact: true }).click();
      await page.clock.runFor(200);
      // 50 caratteri, scritti in 12 secondi con un errore corretto
      await page.fill('#typ-custom', 'La pratica rende veloci: scrivi senza guardare mai');
      await page.selectOption('#typ-duration', '0');
      await page.clock.runFor(200);
      const input = page.locator('#typ-in');
      await input.pressSequentially('La pratica rende veloci: scrivi ');
      await input.press('x');
      await input.press('Backspace');
      await page.clock.runFor(12000);
      await input.pressSequentially('senza guardare mai');
      await page.clock.runFor(500);
      // 50 caratteri giusti / 5 in 0,2 minuti = 50 PPM; 50 battute giuste su 51 = 98%
      await expectValue(page, '[data-testid=typ-wpm]', '50', 'PPM');
      await expectValue(page, '[data-testid=typ-accuracy]', '98%', 'accuratezza');
      await expectValue(page, '[data-testid=typ-time]', '12 s', 'tempo');
      await expectValue(page, '[data-testid=typ-errors]', '1', 'errori');
    },
  });
}
