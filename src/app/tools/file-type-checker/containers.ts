// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Contenitori: ZIP (docx, xlsx, odt, jar…) e OLE2 (doc, xls, ppt, msi, msg), distinti dai nomi delle voci. */
import { ascii, fmt, u16le, u32le, type FileFormat } from './signatures';

export interface ByteSource {
  size: number;
  /** Byte da `start` (compreso) a `end` (escluso), tagliati alla fine del file. */
  read(start: number, end: number): Promise<Uint8Array>;
}

const MAX_DIRECTORY = 4 * 1024 * 1024;

const ZIP = fmt('zip', 'ZIP', 'archive', 'zip cbz xpi vsix whl nupkg appx msix xps oxps sketch key pages numbers crx');
const DOCX = fmt('docx', 'Word (DOCX)', 'document', 'docx dotx');
const DOCM = fmt('docm', 'Word + macro (DOCM)', 'document', 'docm dotm');
const XLSX = fmt('xlsx', 'Excel (XLSX)', 'document', 'xlsx xltx');
const XLSM = fmt('xlsm', 'Excel + macro (XLSM)', 'document', 'xlsm xltm xlam');
const XLSB = fmt('xlsb', 'Excel binary (XLSB)', 'document', 'xlsb');
const PPTX = fmt('pptx', 'PowerPoint (PPTX)', 'document', 'pptx potx ppsx');
const PPTM = fmt('pptm', 'PowerPoint + macro (PPTM)', 'document', 'pptm potm ppsm');
const VSDX = fmt('vsdx', 'Visio (VSDX)', 'document', 'vsdx vstx');
const APK = fmt('apk', 'Android (APK)', 'executable', 'apk');
const WAR = fmt('war', 'Java web (WAR)', 'executable', 'war');
const JAR = fmt('jar', 'Java (JAR)', 'executable', 'jar ear aar');
const IPA = fmt('ipa', 'iOS (IPA)', 'executable', 'ipa');
const KMZ = fmt('kmz', 'Google Earth (KMZ)', 'data', 'kmz');
const THREEMF = fmt('3mf', '3D Manufacturing (3MF)', 'data', '3mf');
const EPUB = fmt('epub', 'EPUB', 'document', 'epub');

/** Contenuto della voce `mimetype`, non compressa e per prima, di OpenDocument ed EPUB. */
const MIMETYPES: Record<string, FileFormat> = {
  'application/epub+zip': EPUB,
  'application/vnd.oasis.opendocument.text': fmt('odt', 'OpenDocument Text (ODT)', 'document', 'odt ott'),
  'application/vnd.oasis.opendocument.spreadsheet': fmt('ods', 'OpenDocument Sheet (ODS)', 'document', 'ods ots'),
  'application/vnd.oasis.opendocument.presentation': fmt('odp', 'OpenDocument Slides (ODP)', 'document', 'odp otp'),
  'application/vnd.oasis.opendocument.graphics': fmt('odg', 'OpenDocument Drawing (ODG)', 'document', 'odg otg'),
};

function zipMimetype(head: Uint8Array): FileFormat | null {
  if (!ascii(head, 30, 'mimetype') || u16le(head, 26) !== 8) return null;
  const start = 38 + u16le(head, 28);
  const value = new TextDecoder().decode(head.subarray(start, start + u32le(head, 18)));
  return MIMETYPES[value.replace(/-template$/, '')] ?? null;
}

/** Nomi delle voci dalla directory centrale, in fondo al file; se non si legge, dalla prima intestazione locale. */
export async function zipNames(src: ByteSource, head: Uint8Array): Promise<string[]> {
  const tailStart = Math.max(0, src.size - 65557);
  const tail = await src.read(tailStart, src.size);
  const names: string[] = [];
  const decoder = new TextDecoder();
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] !== 0x50 || tail[i + 1] !== 0x4b || tail[i + 2] !== 5 || tail[i + 3] !== 6) continue;
    const size = u32le(tail, i + 12);
    // lo scarto rispetto al valore dichiarato copre gli archivi con dati anteposti (autoestraenti)
    const start = tailStart + i - size;
    if (start < 0) break;
    const dir = await src.read(start, start + Math.min(size, MAX_DIRECTORY));
    let p = 0;
    while (p + 46 <= dir.length && ascii(dir, p, 'PK\x01\x02')) {
      const n = u16le(dir, p + 28);
      names.push(decoder.decode(dir.subarray(p + 46, p + 46 + n)));
      p += 46 + n + u16le(dir, p + 30) + u16le(dir, p + 32);
    }
    break;
  }
  if (!names.length && head.length >= 30) names.push(decoder.decode(head.subarray(30, 30 + u16le(head, 26))));
  return names;
}

export function zipFormat(head: Uint8Array, names: readonly string[]): FileFormat {
  const mime = zipMimetype(head);
  if (mime) return mime;
  const has = (name: string): boolean => names.includes(name);
  const under = (prefix: string): boolean => names.some((n) => n.startsWith(prefix));
  if (has('[Content_Types].xml')) {
    const macro = names.some((n) => n.endsWith('vbaProject.bin'));
    if (under('word/')) return macro ? DOCM : DOCX;
    if (has('xl/workbook.bin')) return XLSB;
    if (under('xl/')) return macro ? XLSM : XLSX;
    if (under('ppt/')) return macro ? PPTM : PPTX;
    if (under('visio/')) return VSDX;
    if (under('3D/')) return THREEMF;
  }
  // gli AAR hanno il manifest Android ma non il codice compilato dell'app; le estensioni dei browser hanno manifest.json
  if (has('AndroidManifest.xml') && (has('classes.dex') || has('resources.arsc'))) return APK;
  if (has('manifest.json')) return ZIP;
  if (under('WEB-INF/')) return WAR;
  if (has('META-INF/MANIFEST.MF')) return JAR;
  if (names.some((n) => /^Payload\/[^/]+\.app\//.test(n))) return IPA;
  if (has('doc.kml')) return KMZ;
  return ZIP;
}

const OLE = fmt('ole', 'OLE2 (Microsoft)', 'document', 'doc xls ppt msi msg vsd pub');
const DOC = fmt('doc', 'Word 97-2003 (DOC)', 'document', 'doc dot');
const XLS = fmt('xls', 'Excel 97-2003 (XLS)', 'document', 'xls xlt xla');
const PPT = fmt('ppt', 'PowerPoint 97-2003 (PPT)', 'document', 'ppt pot pps');
const MSG = fmt('msg', 'Outlook (MSG)', 'document', 'msg');
const MSI = fmt('msi', 'Windows Installer (MSI)', 'executable', 'msi msp mst');
const ENCRYPTED = fmt('office-encrypted', 'Office (encrypted)', 'document', 'docx xlsx pptx docm xlsm pptm');

export const isOle = (head: Uint8Array): boolean => u32le(head, 0) === 0xe011cfd0 && u32le(head, 4) === 0xe11ab1a1;

/** Voci della directory OLE2, seguendo la FAT (bastano i 109 settori FAT elencati nell'intestazione). */
export async function oleEntries(src: ByteSource, head: Uint8Array): Promise<{ names: string[]; rootClass: number }> {
  const names: string[] = [];
  let rootClass = 0;
  const shift = u16le(head, 30);
  if (head.length < 512 || (shift !== 9 && shift !== 12)) return { names, rootClass };
  const size = 1 << shift;
  const offset = (sector: number): number => (sector + 1) * size;
  const perSector = size / 4;
  let sector = u32le(head, 48);
  for (let guard = 0; guard < 64 && sector < 0xfffffffa && offset(sector) < src.size; guard++) {
    const data = await src.read(offset(sector), offset(sector) + size);
    for (let p = 0; p + 128 <= data.length; p += 128) {
      const len = Math.min(u16le(data, p + 64), 64);
      let name = '';
      for (let i = 0; i + 2 < len; i += 2) name += String.fromCharCode(u16le(data, p + i));
      if (name) names.push(name);
      // il CLSID della radice distingue l'installer
      if (data[p + 66] === 5) rootClass = u32le(data, p + 80);
    }
    const index = Math.floor(sector / perSector);
    if (index >= 109) break;
    const fat = u32le(head, 76 + index * 4);
    const next = offset(fat) + (sector % perSector) * 4;
    const entry = await src.read(next, next + 4);
    if (entry.length < 4) break;
    sector = u32le(entry, 0);
  }
  return { names, rootClass };
}

export function oleFormat(names: readonly string[], rootClass: number): { format: FileFormat; macro: boolean } {
  const has = (name: string): boolean => names.includes(name);
  const macro = has('VBA') || has('_VBA_PROJECT_CUR') || has('Macros');
  let format = OLE;
  if (has('WordDocument')) format = DOC;
  else if (has('Workbook') || has('Book')) format = XLS;
  else if (has('PowerPoint Document')) format = PPT;
  else if (has('EncryptedPackage')) format = ENCRYPTED;
  else if (names.some((n) => n.startsWith('__substg1.0_'))) format = MSG;
  // {000C1084-0000-0000-C000-000000000046} (pacchetto), 000C1086 (patch)
  else if (rootClass === 0x000c1084 || rootClass === 0x000c1086) format = MSI;
  return { format, macro };
}
