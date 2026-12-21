// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { zlibSync } from 'fflate';
import { PDFDocument, PDFName } from 'pdf-lib';
import { latin, pdfAllText } from '../pdf-common/testing/pdf-bytes';
import { EMPTY_META, infoDict, readMeta, writeMeta } from './pdf-metadata';

async function sample(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  doc.setTitle('Contratto');
  doc.setAuthor('Mario Rossi');
  doc.setKeywords(['a', 'b']);
  doc.setCreationDate(new Date('2026-01-02T03:04:05Z'));
  infoDict(doc).set(PDFName.of('Personale'), doc.context.obj('segreto'));
  const xmp = doc.context.stream('<x:xmpmeta/>', { Type: 'Metadata', Subtype: 'XML' });
  doc.catalog.set(PDFName.of('Metadata'), doc.context.register(xmp));
  return doc.save();
}

describe('metadati PDF', () => {
  it('legge campi standard, date, XMP e chiavi personalizzate', async () => {
    const r = await readMeta(await sample());
    expect(r.meta.title).toBe('Contratto');
    expect(r.meta.author).toBe('Mario Rossi');
    expect(r.meta.created).toBe('2026-01-02T03:04:05.000Z');
    expect(r.hasXmp).toBe(true);
    expect(r.customKeys).toEqual(['Personale']);
    expect(r.pages).toBe(1);
  });
  it('modifica un campo e ne toglie un altro lasciandolo vuoto', async () => {
    const src = await sample();
    const info = await readMeta(src);
    const w = await writeMeta(src, { ...info.meta, title: 'Nuovo', author: '' }, { removeXmp: false, removeCustom: false });
    expect(w.ok).toBe(true);
    if (!w.ok) return;
    const after = await readMeta(w.bytes);
    expect(after.meta.title).toBe('Nuovo');
    expect(after.meta.author).toBe('');
    expect(after.hasXmp).toBe(true);
    expect(after.customKeys).toEqual(['Personale']);
  });
  it('rimozione totale: nessun campo, niente XMP, niente chiavi personalizzate', async () => {
    const w = await writeMeta(await sample(), EMPTY_META, { removeXmp: true, removeCustom: true });
    if (!w.ok) throw new Error('write');
    const after = await readMeta(w.bytes);
    expect(after.meta).toEqual(EMPTY_META);
    expect(after.hasXmp).toBe(false);
    expect(after.customKeys).toEqual([]);
  });
  it('data non valida: errore sul campo', async () => {
    expect(await writeMeta(await sample(), { ...EMPTY_META, created: 'ieri' }, { removeXmp: false, removeCustom: false })).toEqual({ ok: false, field: 'created' });
  });

  // Caso segnalato: XMP e Info di un salvataggio incrementale precedente restavano nel file come oggetti orfani.
  const allText = pdfAllText;
  async function withHistory(): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    doc.addPage([200, 200]);
    const base = latin(await doc.save({ useObjectStreams: false }));
    const root = /\/Root (\d+) 0 R/.exec(base)![1];
    const size = Number(/\/Size (\d+)/.exec(base)![1]);
    const catalog = /(\d+) 0 obj\s*<<\s*\/Type \/Catalog([\s\S]*?)>>\s*endobj/.exec(base)!;
    const xmp = zlibSync(new TextEncoder().encode('<x:xmpmeta><dc:creator>Xmp Creator Person</dc:creator><xmp:CreatorTool>SecretTool 9</xmp:CreatorTool></x:xmpmeta>'));
    let file = base;
    let prev = Number(/startxref\s+(\d+)/.exec(base)![1]);
    const update = (objs: [number, string][], info: number): void => {
      const offsets: [number, number][] = [];
      for (const [n, body] of objs) {
        offsets.push([n, file.length + 1]);
        file += `\n${n} 0 obj\n${body}\nendobj`;
      }
      const xref = file.length + 1;
      file += '\nxref\n' + offsets.map(([n, o]) => `${n} 1\n${String(o).padStart(10, '0')} 00000 n \n`).join('');
      file += `trailer\n<< /Size ${size + 3} /Root ${root} 0 R /Info ${info} 0 R /Prev ${prev} >>\nstartxref\n${xref}\n%%EOF\n`;
      prev = xref;
    };
    const stream = `<< /Type /Metadata /Subtype /XML /Filter /FlateDecode /Length ${xmp.length} >>\nstream\n${latin(xmp)}\nendstream`;
    update([[size, '<< /Author (Old Author Name) /Title (Old Title) >>'], [size + 1, stream], [Number(catalog[1]), `<< /Type /Catalog${catalog[2]} /Metadata ${size + 1} 0 R >>`]], size);
    update([[size + 2, '<< /Author (Current Author) >>']], size + 2);
    return Uint8Array.from(file, (c) => c.charCodeAt(0));
  }
  it('«Remove all»: nei byte non restano né XMP né le Info dei salvataggi precedenti, anche nei flussi compressi', async () => {
    const src = await withHistory();
    const before = allText(src);
    for (const s of ['Xmp Creator Person', 'SecretTool', 'Old Author Name', 'Current Author']) expect(before).toContain(s);
    expect((await readMeta(src)).meta.author).toBe('Current Author');
    const w = await writeMeta(src, EMPTY_META, { removeXmp: true, removeCustom: true });
    if (!w.ok) throw new Error('write');
    const after = allText(w.bytes);
    for (const s of ['Xmp Creator Person', 'SecretTool', 'Old Author Name', 'Old Title', 'Current Author', 'xmpmeta']) expect(after).not.toContain(s);
    expect((await readMeta(w.bytes)).pages).toBe(1);
  });
  it('«Save» con l\'autore tolto non lascia l\'autore di un salvataggio precedente', async () => {
    const src = await withHistory();
    const w = await writeMeta(src, { ...EMPTY_META, title: 'Nuovo' }, { removeXmp: false, removeCustom: false });
    if (!w.ok) throw new Error('write');
    const after = allText(w.bytes);
    expect(after).not.toContain('Old Author Name');
    expect(after).toContain('Xmp Creator Person'); // l'XMP resta se non si chiede di toglierlo
    expect((await readMeta(w.bytes)).hasXmp).toBe(true);
  });
});
