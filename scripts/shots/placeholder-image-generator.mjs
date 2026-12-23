// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di placeholder-image-generator.
export default async function ({ shot, expectValue }) {
  await shot('placeholder-image-generator.png', {
      width: 1280,
      dark: false,
      path: '/placeholder-image-generator/',
      setup: async (page) => {
        const info = () => page.getByTestId('plh-info').innerText();
        await page.fill('#plh-w', '1280');
        await page.fill('#plh-h', '720');
        await page.fill('#plh-text', 'Hero banner');
        await page.waitForFunction(() => /^1280×720 · PNG · placeholder-1280x720\.png$/.test(document.querySelector('[data-testid=plh-info]')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''));
        // contrasto basso: avviso e correzione con un clic
        await page.fill('#plh-bg', '#ffffff');
        await page.fill('#plh-fg', '#eeeeee');
        await page.waitForFunction(() => /insufficiente/.test(document.querySelector('[data-testid=plh-contrast]')?.textContent ?? ''));
        await page.getByTestId('plh-auto').click();
        await expectValue(page, '#plh-fg', '#000000', 'colore del testo dopo la correzione');
        await page.waitForFunction(() => /ottimo/.test(document.querySelector('[data-testid=plh-contrast]')?.textContent ?? ''));
        // dimensione non valida: errore, poi corretta
        await page.fill('#plh-w', '9000');
        await page.waitForSelector('[data-testid=plh-size-error]');
        if (!(await page.getByTestId('plh-download').isDisabled())) throw new Error('con dimensioni non valide «Scarica» dovrebbe essere disattivato');
        await page.getByTestId('plh-preset-16:9').click();
        await page.waitForFunction(() => document.querySelectorAll('[data-testid=plh-size-error]').length === 0);
        await page.fill('#plh-bg', '#2563eb');
        await page.fill('#plh-fg', '#ffffff');
        // formato SVG: lo snippet contiene il data URI
        await page.getByRole('button', { name: 'SVG', exact: true }).click();
        await page.waitForFunction(() => /^<img src="data:image\/svg\+xml/.test(document.querySelector('[data-testid=plh-snippet]')?.textContent ?? ''));
        const txt = await page.getByTestId('plh-snippet').innerText();
        if (!/width="1280" height="720"/.test(txt)) throw new Error('lo snippet non ha le dimensioni: ' + txt.slice(0, 120));
        // download SVG
        const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('plh-download').click()]);
        if (dl.suggestedFilename() !== 'placeholder-1280x720.svg') throw new Error('nome del file: ' + dl.suggestedFilename());
        // serie: dimensioni in elenco e ZIP
        await page.getByRole('button', { name: 'Serie', exact: true }).click();
        await page.waitForSelector('[data-testid=plh-list]');
        await page.waitForFunction(() => /: 4$/.test(document.querySelector('[data-testid=plh-batch-info]')?.textContent?.trim() ?? ''));
        await page.fill('#plh-list', '100x100\nabc\n200x50');
        await page.waitForSelector('[data-testid=plh-list-errors]');
        if (!(await page.getByTestId('plh-zip').isDisabled())) throw new Error('con una riga non valida lo ZIP dovrebbe essere disattivato');
        await page.fill('#plh-list', '1280x720\n800x600\n600x600\n728x90');
        await page.waitForFunction(() => document.querySelectorAll('[data-testid=plh-list-errors]').length === 0);
        const [zipDl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('plh-zip').click()]);
        if (zipDl.suggestedFilename() !== 'placeholders.zip') throw new Error('nome dello ZIP: ' + zipDl.suggestedFilename());
        // torna alla singola immagine per lo screenshot
        await page.getByRole('button', { name: 'Una immagine', exact: true }).click();
        await page.waitForSelector('[data-testid=plh-preview]');
        await page.waitForTimeout(250);
      },
    });
}
