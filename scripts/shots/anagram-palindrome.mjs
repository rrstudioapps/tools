// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di anagram-palindrome.
export default async function ({ shot, expectValue }) {
  await shot('anagram-palindrome.png', {
    width: 1280,
    dark: false,
    path: '/anagram-palindrome/',
    setup: async (page) => {
      await page.fill('#agr-a', 'Attore');
      await page.fill('#agr-b', 'Teatro');
      await expectValue(page, '[data-testid=agr-anagram] .answer', 'Sì, i due testi sono anagrammi.', 'anagramma');
      await expectValue(page, '[data-testid=agr-palindrome] .answer', 'No, al contrario è diverso.', 'palindromo');
      await page.fill('#agr-seed', '42');
      await page.waitForSelector('[data-testid=agr-shuffled]');
      const out = (await page.getByTestId('agr-shuffled').textContent()).trim();
      if ([...out.toLowerCase()].sort().join('') !== 'aeortt') throw new Error('mescolato: ' + out);
    },
  });
}
