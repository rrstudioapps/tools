// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di cv-builder.
export default async function ({ shot, expectValue }) {
  await shot('cv-builder.png', {
    width: 1280,
    dark: false,
    path: '/cv-builder/',
    setup: async (page) => {
      await page.fill('#cvb-name', 'Giulia Bianchi');
      await page.fill('#cvb-headline', 'Responsabile amministrativa');
      await page.fill('#cvb-email', 'giulia@example.com');
      await page.fill('#cvb-profile', 'Dieci anni fra contabilità e controllo di gestione.');
      await page.fill('#cvb-experience-0-title', 'Contabile');
      await page.fill('#cvb-experience-0-org', 'Rossi S.r.l.');
      await page.fill('#cvb-experience-0-from', '2019');
      await page.getByTestId('cvb-experience-0-current').check();
      await page.fill('#cvb-skills', 'Contabilità generale\nFogli di calcolo');
      await expectValue(page, '[data-testid=cvb-preview] .who', 'Giulia Bianchi', 'nome in anteprima');
      await expectValue(page, '[data-testid=cvb-preview] .hint', 'Rossi S.r.l. · 2019 – oggi', 'azienda e periodo');
      await page.fill('#cvb-lang-0', 'Łacina');
      await page.waitForSelector('[data-testid=cvb-lost]');
      await page.fill('#cvb-lang-0', 'Inglese');
      await page.fill('#cvb-level-0', 'B2');
      await page.waitForSelector('[data-testid=cvb-lost]', { state: 'detached' });
      const download = page.waitForEvent('download');
      await page.getByTestId('cvb-download').click();
      const file = (await download).suggestedFilename();
      if (file !== 'curriculum-Giulia Bianchi.pdf') throw new Error('nome del file inatteso: ' + file);
      await expectValue(page, '[data-testid=cvb-status]', 'PDF scaricato. Pagine: 1.', 'esito del PDF');
    },
  });
}
