// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di meta-tag-generator.
export default async function ({ shot, expectValue, must }) {
  await shot('meta-tag-generator.png', {
    width: 1280,
    dark: false,
    path: '/meta-tag-generator/',
    setup: async (page) => {
      await page.fill('#mtg-title', 'Pane fatto in casa: la ricetta del forno');
      await page.fill('#mtg-description', 'Ingredienti, tempi di lievitazione e cottura per preparare a casa una pagnotta croccante, con i consigli del nostro forno.');
      await page.fill('#mtg-url', 'https://example.com/ricette/pane');
      await page.fill('#mtg-image', 'foto.jpg');
      await page.waitForSelector('[data-testid=mtg-issues] li.err');
      await page.fill('#mtg-image', 'https://example.com/pane.jpg');
      await page.fill('#mtg-alt', 'Una pagnotta appena sfornata');
      await page.fill('#mtg-site', 'Forno di prova');
      await page.fill('#mtg-locale', 'it_IT');
      await page.fill('#mtg-theme-light', '#ffffff');
      await expectValue(page, '[data-testid=mtg-title-count]', '40 caratteri (consigliati al massimo 60)', 'conteggio del titolo');
      await page.waitForFunction(() => !document.querySelector('[data-testid=mtg-issues]'));
      const out = await page.getByTestId('mtg-output').innerText();
      for (const needle of [
        '<link rel="canonical" href="https://example.com/ricette/pane">',
        '<meta property="og:image" content="https://example.com/pane.jpg">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="robots" content="index, follow">',
      ]) must(out.includes(needle), 'nel codice manca ' + needle);
    },
  });
}
