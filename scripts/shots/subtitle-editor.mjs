// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di subtitle-editor.
export default async function ({ shot, expectValue }) {
  await shot('subtitle-editor.png', {
    width: 1280,
    dark: false,
    path: '/subtitle-editor/',
    setup: async (page) => {
      const srt = '1\n00:00:01,000 --> 00:00:03,000\n[musica]\n\n2\n00:00:04,000 --> 00:00:05,000\nQuesta battuta è troppo lunga per un solo secondo.\n\n3\n00:00:06,000 --> 00:00:08,000\n<i>A domani.</i>\n';
      await page.fill('#sub-text', srt);
      await expectValue(page, '[data-testid=sub-detected]', 'Formato SRT, battute lette: 3.', 'formato rilevato');
      await page.getByRole('button', { name: 'Sposta', exact: true }).click();
      await page.fill('#sub-shift', '1500');
      await page.getByTestId('sub-sdh').check();
      await expectValue(page, '[data-testid=sub-summary]', 'Battute nel risultato: 2. Da controllare: 1.', 'riepilogo');
      const out = await page.getByTestId('sub-out').inputValue();
      const expected = '1\n00:00:05,500 --> 00:00:06,500\nQuesta battuta è troppo lunga per un solo secondo.\n\n2\n00:00:07,500 --> 00:00:09,500\n<i>A domani.</i>\n';
      if (out !== expected) throw new Error('risultato inatteso: ' + JSON.stringify(out));
      await page.waitForTimeout(200);
    },
  });
}
