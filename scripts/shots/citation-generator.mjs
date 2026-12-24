// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di citation-generator.
export default async function ({ shot, expectValue }) {
  await shot('citation-generator.png', {
    width: 1280,
    dark: false,
    path: '/citation-generator/',
    setup: async (page) => {
      const preview = '[data-testid=cit-preview]';
      // il testo dell'anteprima è fatto di più elementi: si confronta senza gli spazi aggiunti dal template
      const waitPreview = async (needle) => {
        const squash = (s) => s.replace(/\s+/g, '');
        await page
          .waitForFunction(([sel, n]) => (document.querySelector(sel)?.textContent ?? '').replace(/\s+/g, '').includes(n), [preview, squash(needle)], { timeout: 5000 })
          .catch(async () => {
            throw new Error('nell\'anteprima manca «' + needle + '»: ' + (await page.textContent(preview)));
          });
      };
      await page.click('[data-testid=cit-add]');
      await expectValue(page, '[data-testid=cit-error]', 'Scrivi almeno il titolo.', 'titolo mancante');
      await page.fill('#cit-import', '@article{g, author={Goldman, Anne}, title={Questions of Transport}, journal={The Georgia Review}, volume={64}, number={1}, year={2010}, pages={69--88}}');
      await page.click('[data-testid=cit-import-run]');
      await expectValue(page, '[data-testid=cit-import-result]', 'Voci importate: 1.', 'importazione');
      await page.fill('#cit-authors', 'Grazer, Brian\nFishman, Charles');
      await page.fill('#cit-title', 'A Curious Mind: The Secret to a Bigger Life');
      await page.fill('#cit-year', '2015');
      await page.fill('#cit-publisher', 'Simon & Schuster');
      await page.fill('#cit-place', 'New York');
      await waitPreview('Grazer, B., & Fishman, C. (2015).');
      await page.selectOption('#cit-style', 'chicago');
      await waitPreview('Grazer, Brian, and Charles Fishman.');
      await waitPreview('New York: Simon & Schuster, 2015.');
      await page.click('[data-testid=cit-add]');
      await page.waitForFunction(() => document.querySelectorAll('[data-testid=cit-bib] li').length === 2);
      await page.fill('#cit-authors', 'Jackson, L. M.');
      await page.fill('#cit-title', 'The psychology of prejudice');
      await page.fill('#cit-year', '2019');
      await page.fill('#cit-publisher', 'American Psychological Association');
      await page.selectOption('#cit-style', 'apa');
      await waitPreview('Jackson, L. M. (2019). The psychology of prejudice. American Psychological Association.');
      await page.waitForTimeout(200);
    },
  });
}
