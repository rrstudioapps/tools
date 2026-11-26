// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { PDFArray, PDFDict, PDFHexString, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream, PDFString, decodePDFRawStream, type PDFObject } from 'pdf-lib';
import { openForEdit } from '../pdf-common/pdf-file';

/** Allegati di un PDF (file incorporati nel documento): elenco, estrazione, rimozione e aggiunta. */

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
export const MAX_TOTAL_NEW_BYTES = 50 * 1024 * 1024;
export const MAX_NEW_FILES = 50;
export const MAX_NAME = 200;
export const MAX_DESCRIPTION = 300;

export interface AttachmentInfo {
  /** Posizione nell'elenco degli allegati del file (serve per estrarre e rimuovere). */
  index: number;
  name: string;
  /** Dimensione dichiarata dal file, o letta dal contenuto; null se non si sa. */
  size: number | null;
  mime: string;
  description: string;
}

export interface NewAttachment {
  name: string;
  bytes: Uint8Array;
  mime: string;
  description: string;
}

export type AttachError = 'name' | 'dup' | 'size' | 'total' | 'count' | 'range';

interface Entry {
  key: PDFObject;
  /** Filespec così com'è nell'albero (riferimento o dizionario). */
  value: PDFObject;
}

const N = (s: string): PDFName => PDFName.of(s);
const text = (o: PDFObject | undefined): string | null => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : null);

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  html: 'text/html',
  md: 'text/markdown',
  zip: 'application/zip',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
};

/** Tipo del file: quello dichiarato dal browser, altrimenti dedotto dall'estensione, altrimenti generico. */
export function guessMime(name: string, declared: string): string {
  if (declared && /^[\w.+-]+\/[\w.+-]+$/.test(declared)) return declared;
  const ext = /\.([A-Za-z0-9]+)$/.exec(name)?.[1].toLowerCase() ?? '';
  return MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

/** Voci dell'albero /Names/EmbeddedFiles (nodi con /Names o /Kids), nell'ordine in cui compaiono. */
function treeEntries(root: PDFDict | undefined): Entry[] {
  const out: Entry[] = [];
  const seen = new Set<PDFDict>();
  const walk = (node: PDFDict, depth: number): void => {
    if (depth > 16 || seen.has(node)) return;
    seen.add(node);
    const names = node.lookupMaybe(N('Names'), PDFArray);
    if (names) for (let i = 0; i + 1 < names.size(); i += 2) out.push({ key: names.get(i), value: names.get(i + 1) });
    const kids = node.lookupMaybe(N('Kids'), PDFArray);
    if (kids) for (let i = 0; i < kids.size(); i++) {
      const k = kids.lookupMaybe(i, PDFDict);
      if (k) walk(k, depth + 1);
    }
  };
  if (root) walk(root, 0);
  return out;
}

function embeddedRoot(doc: import('pdf-lib').PDFDocument): PDFDict | undefined {
  return doc.catalog.lookupMaybe(N('Names'), PDFDict)?.lookupMaybe(N('EmbeddedFiles'), PDFDict);
}

/** Flusso del contenuto di un filespec (/EF → /F o /UF). */
function fileStream(spec: PDFDict): { stream: PDFStream; ref: PDFRef | undefined } | undefined {
  const ef = spec.lookupMaybe(N('EF'), PDFDict);
  if (!ef) return undefined;
  for (const k of ['UF', 'F']) {
    const raw = ef.get(N(k));
    const stream = ef.lookupMaybe(N(k), PDFStream);
    if (stream) return { stream, ref: raw instanceof PDFRef ? raw : undefined };
  }
  return undefined;
}

function infoOf(doc: import('pdf-lib').PDFDocument, e: Entry, index: number): AttachmentInfo | null {
  const spec = e.value instanceof PDFRef ? doc.context.lookupMaybe(e.value, PDFDict) : e.value instanceof PDFDict ? e.value : undefined;
  if (!spec) return null;
  const name = (text(spec.lookup(N('UF'))) || text(spec.lookup(N('F'))) || text(e.key) || '').trim();
  const fs = fileStream(spec);
  let size: number | null = null;
  let mime = '';
  if (fs) {
    const sub = fs.stream.dict.lookup(N('Subtype'));
    mime = sub instanceof PDFName ? sub.decodeText() : '';
    const declared = fs.stream.dict.lookupMaybe(N('Params'), PDFDict)?.lookup(N('Size'));
    if (declared instanceof PDFNumber) size = declared.asNumber();
    else {
      try {
        size = fs.stream instanceof PDFRawStream ? decodePDFRawStream(fs.stream).decode().length : fs.stream.getContentsSize();
      } catch {
        size = null;
      }
    }
  }
  return { index, name: name || `allegato-${index + 1}`, size, mime: mime || guessMime(name, ''), description: text(spec.lookup(N('Desc'))) ?? '' };
}

export async function listAttachments(bytes: Uint8Array): Promise<{ items: AttachmentInfo[]; pages: number }> {
  const doc = await openForEdit(bytes);
  const items: AttachmentInfo[] = [];
  treeEntries(embeddedRoot(doc)).forEach((e, index) => {
    const info = infoOf(doc, e, index);
    if (info) items.push(info);
  });
  return { items, pages: doc.getPageCount() };
}

/** Contenuto di un allegato (decodificato dal filtro di compressione). */
export async function extractAttachment(bytes: Uint8Array, index: number): Promise<{ name: string; mime: string; bytes: Uint8Array } | null> {
  const doc = await openForEdit(bytes);
  const e = treeEntries(embeddedRoot(doc))[index];
  if (!e) return null;
  const info = infoOf(doc, e, index);
  const spec = e.value instanceof PDFRef ? doc.context.lookupMaybe(e.value, PDFDict) : e.value instanceof PDFDict ? e.value : undefined;
  const fs = spec && fileStream(spec);
  if (!info || !fs) return null;
  const data = fs.stream instanceof PDFRawStream ? decodePDFRawStream(fs.stream).decode() : fs.stream.getContents();
  return { name: info.name, mime: info.mime, bytes: data };
}

/** Controlla i file da aggiungere: nomi, duplicati (anche con gli allegati che restano), dimensioni e quantità. */
export function checkNewAttachments(keptNames: readonly string[], adds: readonly NewAttachment[]): AttachError | null {
  if (adds.length > MAX_NEW_FILES) return 'count';
  const used = new Set(keptNames);
  let total = 0;
  for (const a of adds) {
    const n = a.name.trim();
    if (!n || n.length > MAX_NAME || /[\\/\u0000-\u001f]/.test(n)) return 'name';
    if (used.has(n)) return 'dup';
    used.add(n);
    if (a.bytes.length > MAX_FILE_BYTES) return 'size';
    total += a.bytes.length;
  }
  return total > MAX_TOTAL_NEW_BYTES ? 'total' : null;
}

/**
 * Toglie gli allegati con gli indici dati e aggiunge i nuovi. Se il file ha già un albero di allegati e c'è qualcosa
 * da cambiare, l'albero viene riscritto in forma semplice (un solo elenco) e gli oggetti degli allegati tolti sono
 * cancellati davvero dal file, non solo scollegati.
 */
export async function applyAttachments(
  bytes: Uint8Array,
  change: { remove: readonly number[]; add: readonly NewAttachment[] },
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; error: AttachError }> {
  const doc = await openForEdit(bytes);
  const entries = treeEntries(embeddedRoot(doc));
  const removeSet = new Set(change.remove);
  if ([...removeSet].some((i) => !Number.isInteger(i) || i < 0 || i >= entries.length)) return { ok: false, error: 'range' };
  const kept: Entry[] = [];
  const keptNames: string[] = [];
  const removedRefs: PDFRef[] = [];
  const ctx = doc.context;
  entries.forEach((e, i) => {
    const info = infoOf(doc, e, i);
    if (!removeSet.has(i)) {
      kept.push(e);
      if (info) keptNames.push(info.name);
      return;
    }
    if (e.value instanceof PDFRef) {
      removedRefs.push(e.value);
      const spec = ctx.lookupMaybe(e.value, PDFDict);
      const fs = spec && fileStream(spec);
      if (fs?.ref) removedRefs.push(fs.ref);
      if (spec) {
        const ef = spec.lookupMaybe(N('EF'), PDFDict);
        for (const k of ef?.keys() ?? []) {
          const r = ef?.get(k);
          if (r instanceof PDFRef) removedRefs.push(r);
        }
      }
    }
  });
  const error = checkNewAttachments(keptNames, change.add);
  if (error) return { ok: false, error };
  if (entries.length > 0 && (removeSet.size > 0 || change.add.length > 0)) {
    const names = PDFArray.withContext(ctx);
    for (const e of kept) {
      names.push(e.key);
      names.push(e.value);
    }
    const tree = ctx.obj({});
    tree.set(N('Names'), names);
    const namesDict = doc.catalog.lookup(N('Names'), PDFDict);
    if (kept.length === 0 && change.add.length === 0) namesDict.delete(N('EmbeddedFiles'));
    else namesDict.set(N('EmbeddedFiles'), ctx.register(tree));
    // il riferimento ai file associati (/AF) nel catalogo non deve puntare a oggetti cancellati
    const af = doc.catalog.lookupMaybe(N('AF'), PDFArray);
    if (af) {
      const keep = af.asArray().filter((o) => !(o instanceof PDFRef && removedRefs.some((r) => r.tag === o.tag)));
      doc.catalog.set(N('AF'), ctx.obj(keep));
    }
  }
  for (const r of removedRefs) ctx.delete(r);
  for (const a of change.add) {
    await doc.attach(a.bytes, a.name.trim(), { mimeType: a.mime, description: a.description.trim().slice(0, MAX_DESCRIPTION) || undefined });
  }
  return { ok: true, bytes: await doc.save() };
}
