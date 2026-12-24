// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

export default async function ({ shot, expectValue, must }) {
  await shot('mind-map-maker.png', {
    width: 1280,
    dark: false,
    path: '/mind-map-maker/',
    setup: async (page) => {
      await page.getByTestId('mmp-example').click();
      await expectValue(page, '[data-testid=mmp-count]', 'Voci: 16', 'conteggio');
      const branch = page.getByRole('button', { name: 'Rami di «Spese»', exact: true });
      await branch.click();
      await page.waitForSelector('[data-testid=mmp-branch][aria-expanded=false]');
      must((await branch.getAttribute('aria-expanded')) === 'false', 'il ramo si richiude');
      await page.getByTestId('mmp-expand').click();
      await page.waitForSelector('[data-testid=mmp-branch][aria-expanded=false]', { state: 'detached' });
    },
  });
}
