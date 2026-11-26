// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di pdf-attachments: genera un PDF di prova, usa lo strumento e controlla il file scaricato.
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
  await shot('pdf-attachments.png', {
    width: 1280,
    dark: false,
    path: '/pdf-attachments/',
    setup: async (page) => {
      // PDF con due allegati: se ne toglie uno e se ne aggiunge un terzo
      const d = await PDFDocument.create();
      d.addPage([595, 842]);
      await d.attach(Buffer.from('prima nota'), 'appunti.txt', { mimeType: 'text/plain', description: 'Appunti della riunione' });
      await d.attach(Buffer.from('x;y\n1;2\n'), 'misure.csv', { mimeType: 'text/csv' });
      await loadPdfIn(page, Buffer.from(await d.save()), 'verbale.pdf');
      await page.getByTestId('pat-existing-2').waitFor();
      const first = (await page.getByTestId('pat-existing-1').textContent()) ?? '';
      need(/appunti\.txt/.test(first) && /text\/plain/.test(first), 'allegato 1 non letto: ' + first);
      await page.getByTestId('pat-remove-1').click();
      await page.setInputFiles('[data-testid=pat-files]', [{ name: 'dati.json', mimeType: 'application/json', buffer: Buffer.from('{"ok":true}') }]);
      await page.getByTestId('pat-pending-1').waitFor();
      // stesso nome di un allegato che resta: errore, poi si rinomina
      await page.setInputFiles('[data-testid=pat-files]', [{ name: 'misure.csv', mimeType: 'text/csv', buffer: Buffer.from('a') }]);
      await page.getByTestId('pat-error').waitFor();
      await page.fill('#pat-n-2', 'misure-2.csv');
      await page.waitForSelector('[data-testid=pat-error]', { state: 'detached', timeout: 5000 });
      const out = await downloadBuffer(page, () => page.getByTestId('pat-download').click());
      need(/-allegati\.pdf$/.test(out.name), 'nome file: ' + out.name);
      const doc = await PDFDocument.load(out.buffer);
      const names = doc.catalog.lookup(PDFName.of('Names')).lookup(PDFName.of('EmbeddedFiles')).lookup(PDFName.of('Names'));
      const keys = [];
      for (let i = 0; i < names.size(); i += 2) keys.push(names.lookup(i).decodeText());
      need(keys.join(',') === 'misure.csv,dati.json,misure-2.csv', 'allegati nel file: ' + keys.join(','));
      await page.getByTestId('pat-done').waitFor();
    },
  });
}
