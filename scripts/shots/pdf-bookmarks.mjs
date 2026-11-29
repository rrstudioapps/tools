// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di pdf-bookmarks: genera un PDF di prova, usa lo strumento e controlla il file scaricato.
import { PDFDocument, PDFName } from 'pdf-lib';

export default async function ({ shot }) {
  const need = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };
  const downloadBuffer = async (page, click) => {
    const [dl] = await Promise.all([page.waitForEvent('download'), click()]);
    const chunks = [];
    for await (const c of await dl.createReadStream()) chunks.push(c);
    return { name: dl.suggestedFilename(), buffer: Buffer.concat(chunks) };
  };
  const loadPdfIn = async (page, buffer, name = 'documento.pdf') => {
    await page.setInputFiles('app-file-drop input[type=file]', [{ name, mimeType: 'application/pdf', buffer }]);
    await page.waitForSelector('[data-testid=pdf-info]');
  };
  await shot('pdf-bookmarks.png', {
    width: 1280,
    dark: false,
    path: '/pdf-bookmarks/',
    setup: async (page) => {
      // PDF di 5 pagine vuote, senza indice
      const d = await PDFDocument.create();
      for (let i = 0; i < 5; i++) d.addPage([595, 842]);
      await loadPdfIn(page, Buffer.from(await d.save()), 'relazione.pdf');
      await page.getByTestId('pbk-existing').waitFor();
      need(/non ha segnalibri/i.test((await page.getByTestId('pbk-existing').textContent()) ?? ''), 'il file dovrebbe risultare senza segnalibri');
      const add = async (title, pageNo, level) => {
        await page.fill('#pbk-title', title);
        await page.fill('#pbk-page', String(pageNo));
        // per valore: con una stringa Playwright cerca anche l'etichetta, e l'opzione di valore 0 ha etichetta «1»
        if (level !== undefined) await page.selectOption('#pbk-level', { value: String(level) });
        await page.getByTestId('pbk-add').click();
      };
      await add('Introduzione', 1);
      await add('Capitolo 1', 2);
      await add('Sezione 1.1', 3, 1);
      // pagina fuori dal documento: errore e nessuna voce aggiunta
      await page.fill('#pbk-title', 'Sbagliata');
      await page.fill('#pbk-page', '9');
      await page.getByTestId('pbk-add').click();
      await page.getByTestId('pbk-add-error').waitFor();
      await page.fill('#pbk-title', '');
      await page.fill('#pbk-page', '4');
      await add('Capitolo 2', 5, 0);
      await page.getByTestId('pbk-row-4').waitFor();
      need((await page.inputValue('#pbk-t-2')) === 'Sezione 1.1', 'titolo della terza voce non corretto');
      // sposta «Capitolo 2» sopra «Capitolo 1» e poi di nuovo giù
      await page.getByRole('button', { name: 'Sposta su (4)' }).click();
      await page.waitForFunction(() => document.querySelector('#pbk-t-1')?.value === 'Capitolo 2', null, { timeout: 5000 });
      await page.getByRole('button', { name: 'Sposta giù (2)' }).click();
      await page.waitForFunction(() => document.querySelector('#pbk-t-3')?.value === 'Capitolo 2', null, { timeout: 5000 });
      const out = await downloadBuffer(page, () => page.getByTestId('pbk-download').click());
      need(/-segnalibri\.pdf$/.test(out.name), 'nome file: ' + out.name);
      const doc = await PDFDocument.load(out.buffer);
      need(doc.getPageCount() === 5, 'pagine cambiate');
      const root = doc.catalog.lookup(PDFName.of('Outlines'));
      need(root && String(root.get(PDFName.of('Count'))) === '4', 'Count dell\'indice atteso 4');
      await page.getByTestId('pbk-done').waitFor();
    },
  });
}
