// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Scenario di pdf-compare: due PDF di prova con una riga cambiata e una pagina aggiunta.
import { PDFDocument, StandardFonts } from 'pdf-lib';

export default async function ({ shot, expectValue }) {
  const need = (cond, msg) => {
    if (!cond) throw new Error(msg);
  };
  const make = async (pages) => {
    const d = await PDFDocument.create();
    const font = await d.embedFont(StandardFonts.Helvetica);
    for (const lines of pages) {
      const page = d.addPage([420, 300]);
      lines.forEach((l, i) => page.drawText(l, { x: 40, y: 240 - i * 28, size: 16, font }));
    }
    return Buffer.from(await d.save());
  };
  const terms = (amount) => ['Contratto di locazione', `Il canone mensile e di euro ${amount}`, 'La durata e di quattro anni'];
  const sign = ['Firme delle parti', 'Luogo e data'];
  await shot('pdf-compare.png', {
    width: 1280,
    dark: false,
    path: '/pdf-compare/',
    setup: async (page) => {
      const pdf = async (side, name, pages) => {
        await page.setInputFiles(`[data-testid=pcm-${side}] input[type=file]`, [{ name, mimeType: 'application/pdf', buffer: await make(pages) }]);
        await page.waitForSelector(`[data-testid=pcm-info-${side}]`);
      };
      await pdf('a', 'contratto.pdf', [terms(500), sign]);
      await pdf('b', 'contratto-nuovo.pdf', [terms(550), ['Allegato A', 'Inventario dei mobili'], sign]);
      await expectValue(
        page,
        '[data-testid=pcm-summary]',
        'Pagine cambiate nel testo: 1. Solo nell\'aspetto: 0. Aggiunte: 1. Tolte: 0. Uguali: 1.',
        'riepilogo',
      );
      await page.waitForSelector('[data-testid=pcm-pixels]');
      need(/euro 550/.test((await page.getByTestId('pcm-lines').textContent()) ?? ''), 'manca la riga cambiata');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('pcm-report').click()]);
      need(dl.suggestedFilename() === 'differenze.txt', 'nome rapporto: ' + dl.suggestedFilename());
      const chunks = [];
      for await (const c of await dl.createReadStream()) chunks.push(c);
      const report = Buffer.concat(chunks).toString('utf8');
      need(report.includes('+Il canone mensile e di euro 550') && report.includes('Pagina 2, solo nel modificato'), 'rapporto: ' + report);
      await page.waitForTimeout(300);
    },
  });
}
