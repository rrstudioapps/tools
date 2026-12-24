// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di chord-scale-finder.
export default async function ({ shot, expectValue }) {
  await shot('chord-scale-finder.png', {
    width: 1280,
    dark: false,
    path: '/chord-scale-finder/',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Dalle note', exact: true }).click();
      await page.fill('#csf-notes', 'Mi Sol Do');
      await expectValue(page, '[data-testid=csf-title]', 'Do/Mi');
      await page.getByRole('button', { name: 'Scala', exact: true }).click();
      await page.selectOption('#csf-root', 'F#');
      await expectValue(page, '[data-testid=csf-title]', 'Fa♯ maggiore');
      await expectValue(page, '[data-testid=csf-tones]', 'Fa♯ Sol♯ La♯ Si Do♯ Re♯ Mi♯');
    },
  });
}
