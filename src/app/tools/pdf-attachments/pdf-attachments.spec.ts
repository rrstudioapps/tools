// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { MAX_FILE_BYTES, MAX_NAME, MAX_NEW_FILES, MAX_TOTAL_NEW_BYTES, NewAttachment, applyAttachments, checkNewAttachments, extractAttachment, guessMime, listAttachments } from './pdf-attachments';

// TextEncoder restituisce un Uint8Array dell'ambiente di prova, non riconosciuto da pdf-lib: lo si ricopia
const enc = (s: string): Uint8Array => Uint8Array.from(new TextEncoder().encode(s));
const att = (name: string, body: string, mime = 'text/plain', description = ''): NewAttachment => ({ name, bytes: enc(body), mime, description });

async function blank(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage([200, 200]);
  return doc.save();
}
async function withFiles(files: NewAttachment[]): Promise<Uint8Array> {
  const r = await applyAttachments(await blank(), { remove: [], add: files });
  if (!r.ok) throw new Error(r.error);
  return r.bytes;
}

/** Nomi e descrizioni degli allegati letti da pdf.js (lettore indipendente; il contenuto non lo restituisce). */
async function viaPdfjs(bytes: Uint8Array): Promise<Record<string, string> | null> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: bytes.slice(), useWorkerFetch: false, verbosity: 0, disableFontFace: true });
  try {
    const doc = await task.promise;
    const a = (await doc.getAttachments()) as Map<string, { filename: string; description: string }> | null;
    if (!a || a.size === 0) return null;
    return Object.fromEntries([...a.values()].map((x) => [x.filename, x.description]));
  } finally {
    await task.destroy();
  }
}

/** Nome → contenuto, con la nostra estrazione. */
async function contents(bytes: Uint8Array): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const i of (await listAttachments(bytes)).items) {
    const e = await extractAttachment(bytes, i.index);
    out[i.name] = new TextDecoder().decode(e!.bytes);
  }
  return out;
}

describe('aggiunta di allegati', () => {
  it('pdf.js trova nome e contenuto degli allegati aggiunti', async () => {
    const out = await withFiles([att('note.txt', 'ciao mondo', 'text/plain', 'Appunti'), att('dati.csv', 'a;b\n1;2', 'text/csv')]);
    expect(await viaPdfjs(out)).toEqual({ 'note.txt': 'Appunti', 'dati.csv': '' });
    expect(await contents(out)).toEqual({ 'note.txt': 'ciao mondo', 'dati.csv': 'a;b\n1;2' });
  });
  it('elenco con dimensione, tipo e descrizione', async () => {
    const out = await withFiles([att('note.txt', 'ciao mondo', 'text/plain', 'Appunti'), att('vuoto.bin', '', 'application/octet-stream')]);
    const l = await listAttachments(out);
    expect(l.pages).toBe(1);
    expect(l.items).toEqual([
      { index: 0, name: 'note.txt', size: 10, mime: 'text/plain', description: 'Appunti' },
      { index: 1, name: 'vuoto.bin', size: 0, mime: 'application/octet-stream', description: '' },
    ]);
  });
  it('nome con accenti e caratteri non latini', async () => {
    const out = await withFiles([att('relazione città 日本.txt', 'x')]);
    expect((await listAttachments(out)).items[0].name).toBe('relazione città 日本.txt');
  });
  it('aggiunge a un file che ha già allegati senza perdere i vecchi', async () => {
    const first = await withFiles([att('a.txt', 'uno')]);
    const r = await applyAttachments(first, { remove: [], add: [att('b.txt', 'due')] });
    if (!r.ok) throw new Error(r.error);
    expect(await contents(r.bytes)).toEqual({ 'a.txt': 'uno', 'b.txt': 'due' });
    expect(Object.keys((await viaPdfjs(r.bytes)) ?? {}).sort()).toEqual(Object.keys(await contents(r.bytes)).sort());
  });
  it('contenuto binario arbitrario invariato (tutti i 256 valori di byte)', async () => {
    const data = Uint8Array.from({ length: 256 }, (_, i) => i);
    const out = await withFiles([{ name: 'bin.dat', bytes: data, mime: 'application/octet-stream', description: '' }]);
    expect(Array.from((await extractAttachment(out, 0))!.bytes)).toEqual(Array.from(data));
  });
});

describe('estrazione e rimozione', () => {
  it('estrae contenuto, nome e tipo; indice inesistente: null', async () => {
    const out = await withFiles([att('a.txt', 'uno'), att('b.json', '{"x":1}', 'application/json')]);
    const e = await extractAttachment(out, 1);
    expect(e?.name).toBe('b.json');
    expect(e?.mime).toBe('application/json');
    expect(new TextDecoder().decode(e!.bytes)).toBe('{"x":1}');
    expect(await extractAttachment(out, 2)).toBeNull();
    expect(await extractAttachment(await blank(), 0)).toBeNull();
  });
  it('PDF senza allegati: elenco vuoto', async () => {
    expect((await listAttachments(await blank())).items).toEqual([]);
  });
  it('rimuove un allegato e lascia gli altri', async () => {
    const out = await withFiles([att('a.txt', 'uno'), att('b.txt', 'due'), att('c.txt', 'tre')]);
    const r = await applyAttachments(out, { remove: [1], add: [] });
    if (!r.ok) throw new Error(r.error);
    expect(await contents(r.bytes)).toEqual({ 'a.txt': 'uno', 'c.txt': 'tre' });
    expect(Object.keys((await viaPdfjs(r.bytes)) ?? {}).sort()).toEqual(Object.keys(await contents(r.bytes)).sort());
  });
  it('rimuovendo tutti non resta niente, e il contenuto sparisce davvero dal file', async () => {
    const out = await withFiles([att('segreto.txt', 'CONTENUTO-RISERVATO-DA-NON-LASCIARE')]);
    const r = await applyAttachments(out, { remove: [0], add: [] });
    if (!r.ok) throw new Error(r.error);
    expect(await viaPdfjs(r.bytes)).toBeNull();
    expect((await listAttachments(r.bytes)).items).toEqual([]);
    const doc = await PDFDocument.load(r.bytes);
    expect(doc.catalog.lookup(PDFName.of('Names'))?.toString() ?? '').not.toContain('EmbeddedFiles');
    // nessun oggetto del file (anche dentro i flussi compressi) è più un allegato o una specifica di file
    const types = doc.context.enumerateIndirectObjects().map(([, o]) => (o as { dict?: PDFDict }).dict?.get(PDFName.of('Type')) ?? (o as PDFDict).get?.(PDFName.of('Type')));
    expect(types.map(String)).not.toContain('/EmbeddedFile');
    expect(types.map(String)).not.toContain('/Filespec');
  });
  it('toglie e aggiunge insieme; indice fuori elenco: errore', async () => {
    const out = await withFiles([att('a.txt', 'uno')]);
    const r = await applyAttachments(out, { remove: [0], add: [att('a.txt', 'nuovo')] });
    if (!r.ok) throw new Error(r.error);
    expect(await contents(r.bytes)).toEqual({ 'a.txt': 'nuovo' });
    expect(Object.keys((await viaPdfjs(r.bytes)) ?? {}).sort()).toEqual(Object.keys(await contents(r.bytes)).sort());
    expect(await applyAttachments(out, { remove: [5], add: [] })).toEqual({ ok: false, error: 'range' });
    expect(await applyAttachments(out, { remove: [-1], add: [] })).toEqual({ ok: false, error: 'range' });
  });
  it('legge anche un albero con /Kids e rimuove ripulendo il file associato (/AF)', async () => {
    const base = await withFiles([att('a.txt', 'uno'), att('b.txt', 'due')]);
    const doc = await PDFDocument.load(base);
    const names = doc.catalog.lookup(PDFName.of('Names'), PDFDict);
    const ef = names.lookup(PDFName.of('EmbeddedFiles'), PDFDict);
    const leaf = doc.context.register(ef);
    const root = doc.context.obj({ Kids: [leaf] });
    names.set(PDFName.of('EmbeddedFiles'), doc.context.register(root));
    const kids = await doc.save();
    expect((await listAttachments(kids)).items.map((i) => i.name)).toEqual(['a.txt', 'b.txt']);
    const r = await applyAttachments(kids, { remove: [0], add: [] });
    if (!r.ok) throw new Error(r.error);
    expect(await contents(r.bytes)).toEqual({ 'b.txt': 'due' });
    expect(Object.keys((await viaPdfjs(r.bytes)) ?? {}).sort()).toEqual(Object.keys(await contents(r.bytes)).sort());
  });
});

describe('limiti e controlli', () => {
  it('nomi non validi, duplicati (anche con quelli che restano), dimensioni, quantità', () => {
    expect(checkNewAttachments([], [att('', 'x')])).toBe('name');
    expect(checkNewAttachments([], [att('  ', 'x')])).toBe('name');
    expect(checkNewAttachments([], [att('a/b.txt', 'x')])).toBe('name');
    expect(checkNewAttachments([], [att('x'.repeat(MAX_NAME + 1), 'x')])).toBe('name');
    expect(checkNewAttachments(['a.txt'], [att('a.txt', 'x')])).toBe('dup');
    expect(checkNewAttachments([], [att('a.txt', 'x'), att('a.txt', 'y')])).toBe('dup');
    expect(checkNewAttachments([], [{ name: 'g.bin', bytes: new Uint8Array(MAX_FILE_BYTES + 1), mime: '', description: '' }])).toBe('size');
    const big = (n: string): NewAttachment => ({ name: n, bytes: new Uint8Array(MAX_FILE_BYTES), mime: '', description: '' });
    expect(checkNewAttachments([], [big('1'), big('2')])).toBeNull();
    expect(MAX_TOTAL_NEW_BYTES).toBeLessThan(MAX_FILE_BYTES * 3);
    expect(checkNewAttachments([], [big('1'), big('2'), big('3')])).toBe('total');
    expect(checkNewAttachments([], Array.from({ length: MAX_NEW_FILES + 1 }, (_, i) => att(`f${i}`, ''))) ).toBe('count');
    expect(checkNewAttachments([], [att('ok.txt', 'x')])).toBeNull();
  });
  it('applyAttachments rifiuta senza produrre il file', async () => {
    expect(await applyAttachments(await blank(), { remove: [], add: [att('a/b', 'x')] })).toEqual({ ok: false, error: 'name' });
  });
  it('guessMime: dichiarato, estensione, sconosciuto', () => {
    expect(guessMime('a.pdf', 'application/pdf')).toBe('application/pdf');
    expect(guessMime('FOTO.JPG', '')).toBe('image/jpeg');
    expect(guessMime('senza-estensione', '')).toBe('application/octet-stream');
    expect(guessMime('a.xyz', 'non valido')).toBe('application/octet-stream');
  });
});
