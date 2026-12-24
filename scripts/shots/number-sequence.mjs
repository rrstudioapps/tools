// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di number-sequence.
export default async function ({ shot, expectValue }) {
  await shot('number-sequence.png', {
    width: 1280,
    dark: false,
    path: '/number-sequence/',
    setup: async (page) => {
      await page.fill('#nsq-input', '1 4 9 16');
      await expectValue(page, '[data-testid=nsq-next-squares]', '25; 36; 49; 64; 81', 'quadrati successivi');
      await page.fill('#nsq-input', '2 6 18 54');
      await expectValue(page, '[data-testid=nsq-next-geometric]', '162; 486; 1458; 4374; 13122', 'geometrica successiva');
      await page.getByTestId('nsq-use-geometric').click();
      await expectValue(page, '#nsq-n', '5', 'posizione dal riconoscimento');
      await expectValue(page, '[data-testid=nsq-term]', '162', 'quinto termine');
      // stato finale: somma di una progressione
      await page.fill('#nsq-n', '12');
      await expectValue(page, '[data-testid=nsq-term]', '354294', 'dodicesimo termine');
      await expectValue(page, '[data-testid=nsq-sum]', '531440', 'somma di 12 termini');
    },
  });
}
