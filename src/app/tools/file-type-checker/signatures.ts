// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Firme iniziali (magic number) dei formati riconosciuti. Le etichette sono nomi di formato, uguali nelle due lingue. */

export type FileKind = 'image' | 'audio' | 'video' | 'document' | 'archive' | 'executable' | 'font' | 'data' | 'text';

export interface FileFormat {
  id: string;
  label: string;
  kind: FileKind;
  /** Estensioni ammesse, senza punto; la prima è quella tipica. */
  exts: readonly string[];
}

export function fmt(id: string, label: string, kind: FileKind, exts: string): FileFormat {
  return { id, label, kind, exts: exts.split(' ') };
}

export const ascii = (b: Uint8Array, at: number, text: string): boolean => {
  if (at + text.length > b.length) return false;
  for (let i = 0; i < text.length; i++) if (b[at + i] !== text.charCodeAt(i)) return false;
  return true;
};
const bytes = (b: Uint8Array, at: number, values: readonly number[]): boolean =>
  at + values.length <= b.length && values.every((v, i) => b[at + i] === v);
export const u16le = (b: Uint8Array, at: number): number => (b[at] | (b[at + 1] << 8)) >>> 0;
export const u32le = (b: Uint8Array, at: number): number => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;
export const u32be = (b: Uint8Array, at: number): number => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;

/** Prima posizione di `text` entro `limit` byte, o -1. */
function find(b: Uint8Array, text: string, limit: number): number {
  const end = Math.min(b.length, limit) - text.length;
  for (let i = 0; i <= end; i++) if (ascii(b, i, text)) return i;
  return -1;
}

type Test = (b: Uint8Array) => boolean;
const at = (offset: number, text: string): Test => (b) => ascii(b, offset, text);
const hex = (values: readonly number[], offset = 0): Test => (b) => bytes(b, offset, values);
const riff = (type: string): Test => (b) => ascii(b, 0, 'RIFF') && ascii(b, 8, type);
const brand = (...brands: string[]): Test => (b) => ascii(b, 4, 'ftyp') && brands.some((s) => ascii(b, 8, s));

/** In ordine: il primo che corrisponde vince, quindi le firme più specifiche vanno prima. */
const RULES: readonly (readonly [FileFormat, Test])[] = [
  // immagini
  [fmt('apng', 'APNG', 'image', 'png apng'), (b) => bytes(b, 0, [0x89, 0x50, 0x4e, 0x47]) && find(b, 'acTL', 4096) >= 0],
  [fmt('png', 'PNG', 'image', 'png'), hex([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  [fmt('jpg', 'JPEG', 'image', 'jpg jpeg jfif jpe'), hex([0xff, 0xd8, 0xff])],
  [fmt('gif', 'GIF', 'image', 'gif'), (b) => ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a')],
  [fmt('webp', 'WebP', 'image', 'webp'), riff('WEBP')],
  [fmt('bmp', 'BMP', 'image', 'bmp dib'), (b) => ascii(b, 0, 'BM') && b.length > 14 && u32le(b, 6) === 0],
  [fmt('cr2', 'Canon CR2', 'image', 'cr2'), (b) => ascii(b, 0, 'II*\0') && ascii(b, 8, 'CR')],
  [fmt('tiff', 'TIFF', 'image', 'tif tiff dng nef arw'), (b) => ascii(b, 0, 'II*\0') || ascii(b, 0, 'MM\0*')],
  [fmt('ico', 'ICO', 'image', 'ico'), (b) => bytes(b, 0, [0, 0, 1, 0]) && b[4] > 0 && b[5] === 0 && b[9] === 0],
  [fmt('cur', 'CUR', 'image', 'cur'), (b) => bytes(b, 0, [0, 0, 2, 0]) && b[4] > 0 && b[5] === 0 && b[9] === 0],
  [fmt('psd', 'Photoshop PSD', 'image', 'psd psb'), at(0, '8BPS')],
  [fmt('xcf', 'GIMP XCF', 'image', 'xcf'), at(0, 'gimp xcf ')],
  [fmt('heic', 'HEIC/HEIF', 'image', 'heic heif'), brand('heic', 'heix', 'hevc', 'mif1', 'msf1')],
  [fmt('avif', 'AVIF', 'image', 'avif'), brand('avif', 'avis')],
  [fmt('cr3', 'Canon CR3', 'image', 'cr3'), brand('crx ')],
  [fmt('jp2', 'JPEG 2000', 'image', 'jp2 j2k jpf jpx'), (b) => bytes(b, 0, [0, 0, 0, 0x0c, 0x6a, 0x50, 0x20, 0x20]) || bytes(b, 0, [0xff, 0x4f, 0xff, 0x51])],
  [fmt('jxl', 'JPEG XL', 'image', 'jxl'), (b) => bytes(b, 0, [0xff, 0x0a]) || bytes(b, 0, [0, 0, 0, 0x0c, 0x4a, 0x58, 0x4c, 0x20])],
  [fmt('djvu', 'DjVu', 'document', 'djvu djv'), at(0, 'AT&TFORM')],
  // audio
  [fmt('wav', 'WAV', 'audio', 'wav'), riff('WAVE')],
  [fmt('flac', 'FLAC', 'audio', 'flac'), at(0, 'fLaC')],
  [fmt('opus', 'Opus (Ogg)', 'audio', 'opus ogg oga'), (b) => ascii(b, 0, 'OggS') && ascii(b, 28, 'OpusHead')],
  [fmt('ogv', 'Ogg Theora', 'video', 'ogv ogg ogx'), (b) => ascii(b, 0, 'OggS') && ascii(b, 29, 'theora')],
  [fmt('ogg', 'Ogg', 'audio', 'ogg oga ogv ogx spx'), at(0, 'OggS')],
  [fmt('midi', 'MIDI', 'audio', 'mid midi'), at(0, 'MThd')],
  [fmt('aiff', 'AIFF', 'audio', 'aif aiff aifc'), (b) => ascii(b, 0, 'FORM') && (ascii(b, 8, 'AIFF') || ascii(b, 8, 'AIFC'))],
  [fmt('amr', 'AMR', 'audio', 'amr'), at(0, '#!AMR')],
  [fmt('m4a', 'M4A', 'audio', 'm4a m4b m4r mp4'), brand('M4A ', 'M4B ')],
  [fmt('mp3', 'MP3', 'audio', 'mp3'), (b) => ascii(b, 0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2 && b[2] >> 4 !== 0xf && (b[2] & 0x0c) !== 0x0c)],
  [fmt('aac', 'AAC (ADTS)', 'audio', 'aac'), (b) => b[0] === 0xff && (b[1] & 0xf6) === 0xf0],
  // video
  [fmt('mov', 'QuickTime', 'video', 'mov qt'), brand('qt  ')],
  [fmt('3gp', '3GPP', 'video', '3gp 3g2'), brand('3gp', '3g2')],
  [fmt('mp4', 'MP4', 'video', 'mp4 m4v m4a'), at(4, 'ftyp')],
  [fmt('webm', 'WebM', 'video', 'webm'), (b) => bytes(b, 0, [0x1a, 0x45, 0xdf, 0xa3]) && find(b, 'webm', 64) >= 0],
  [fmt('mkv', 'Matroska', 'video', 'mkv mka mks mk3d'), hex([0x1a, 0x45, 0xdf, 0xa3])],
  [fmt('avi', 'AVI', 'video', 'avi'), riff('AVI ')],
  [fmt('flv', 'Flash Video', 'video', 'flv'), at(0, 'FLV\x01')],
  [fmt('wmv', 'ASF (WMV/WMA)', 'video', 'wmv wma asf'), hex([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11])],
  [fmt('mpg', 'MPEG', 'video', 'mpg mpeg vob'), (b) => bytes(b, 0, [0, 0, 1, 0xba]) || bytes(b, 0, [0, 0, 1, 0xb3])],
  [fmt('mpegts', 'MPEG-TS', 'video', 'ts mts'), (b) => b.length > 376 && b[0] === 0x47 && b[188] === 0x47 && b[376] === 0x47],
  // documenti
  [fmt('pdf', 'PDF', 'document', 'pdf ai'), at(0, '%PDF-')],
  [fmt('rtf', 'RTF', 'document', 'rtf doc'), at(0, '{\\rtf')],
  [fmt('ps', 'PostScript', 'document', 'ps eps ai'), at(0, '%!PS')],
  [fmt('chm', 'Windows Help (CHM)', 'document', 'chm'), at(0, 'ITSF')],
  // archivi
  [fmt('rar', 'RAR', 'archive', 'rar cbr'), at(0, 'Rar!\x1a\x07')],
  [fmt('7z', '7-Zip', 'archive', '7z cb7'), hex([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c])],
  [fmt('gz', 'Gzip', 'archive', 'gz tgz svgz'), hex([0x1f, 0x8b, 0x08])],
  [fmt('bz2', 'Bzip2', 'archive', 'bz2 tbz2'), (b) => ascii(b, 0, 'BZh') && b[3] >= 0x31 && b[3] <= 0x39],
  [fmt('xz', 'XZ', 'archive', 'xz txz'), hex([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00])],
  [fmt('zst', 'Zstandard', 'archive', 'zst tzst'), hex([0x28, 0xb5, 0x2f, 0xfd])],
  [fmt('lz4', 'LZ4', 'archive', 'lz4'), hex([0x04, 0x22, 0x4d, 0x18])],
  [fmt('lzip', 'Lzip', 'archive', 'lz'), at(0, 'LZIP')],
  [fmt('z', 'Unix compress', 'archive', 'z'), hex([0x1f, 0x9d])],
  [fmt('cab', 'Microsoft Cabinet', 'archive', 'cab'), at(0, 'MSCF')],
  [fmt('deb', 'Debian (deb)', 'executable', 'deb udeb'), at(0, '!<arch>\ndebian')],
  [fmt('ar', 'Unix ar', 'archive', 'a ar lib'), at(0, '!<arch>\n')],
  [fmt('rpm', 'RPM', 'executable', 'rpm'), hex([0xed, 0xab, 0xee, 0xdb])],
  [fmt('tar', 'TAR', 'archive', 'tar'), at(257, 'ustar')],
  [fmt('iso', 'ISO 9660', 'archive', 'iso'), at(32769, 'CD001')],
  // eseguibili
  [fmt('exe', 'Windows (PE/MZ)', 'executable', 'exe dll scr sys com cpl ocx drv efi mui node pyd ax'), at(0, 'MZ')],
  [fmt('elf', 'ELF (Linux)', 'executable', 'elf so o bin out ko axf appimage run node'), at(0, '\x7fELF')],
  [fmt('macho', 'Mach-O (macOS)', 'executable', 'dylib bundle o'), (b) => [0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe].includes(u32be(b, 0))],
  // CAFEBABE è condiviso: nei Mach-O universali segue il numero di architetture (piccolo), nelle classi Java la versione
  [fmt('macho-fat', 'Mach-O universal', 'executable', 'dylib bundle o'), (b) => u32be(b, 0) === 0xcafebabe && u32be(b, 4) < 40],
  [fmt('class', 'Java class', 'executable', 'class'), (b) => u32be(b, 0) === 0xcafebabe],
  [fmt('wasm', 'WebAssembly', 'executable', 'wasm'), at(0, '\0asm')],
  [fmt('dex', 'Android DEX', 'executable', 'dex'), at(0, 'dex\n')],
  [fmt('lnk', 'Windows shortcut (LNK)', 'executable', 'lnk'), hex([0x4c, 0, 0, 0, 0x01, 0x14, 0x02, 0])],
  [fmt('swf', 'Flash (SWF)', 'executable', 'swf'), (b) => (ascii(b, 0, 'FWS') || ascii(b, 0, 'CWS') || ascii(b, 0, 'ZWS')) && b[3] > 0 && b[3] < 60],
  // font
  [fmt('woff', 'WOFF', 'font', 'woff'), at(0, 'wOFF')],
  [fmt('woff2', 'WOFF2', 'font', 'woff2'), at(0, 'wOF2')],
  [fmt('otf', 'OpenType', 'font', 'otf'), at(0, 'OTTO')],
  [fmt('ttc', 'TrueType Collection', 'font', 'ttc otc'), at(0, 'ttcf')],
  [fmt('ttf', 'TrueType', 'font', 'ttf otf'), (b) => bytes(b, 0, [0, 1, 0, 0, 0]) && b[5] > 0 && b[5] < 64],
  // dati
  [fmt('sqlite', 'SQLite', 'data', 'sqlite sqlite3 db db3'), at(0, 'SQLite format 3\0')],
  [fmt('pcap', 'PCAP', 'data', 'pcap cap'), (b) => [0xa1b2c3d4, 0xd4c3b2a1, 0xa1b23c4d, 0x4d3cb2a1].includes(u32be(b, 0))],
  [fmt('pcapng', 'PCAPNG', 'data', 'pcapng'), hex([0x0a, 0x0d, 0x0d, 0x0a])],
  [fmt('parquet', 'Parquet', 'data', 'parquet'), at(0, 'PAR1')],
  [fmt('pst', 'Outlook PST', 'data', 'pst ost'), at(0, '!BDN')],
  [fmt('kdbx', 'KeePass', 'data', 'kdbx kdb'), hex([0x03, 0xd9, 0xa2, 0x9a])],
  [fmt('dicom', 'DICOM', 'data', 'dcm dicom'), at(128, 'DICM')],
  [fmt('torrent', 'BitTorrent', 'data', 'torrent'), at(0, 'd8:announce')],
  [fmt('blend', 'Blender', 'data', 'blend'), at(0, 'BLENDER')],
];

export function matchSignature(head: Uint8Array): FileFormat | null {
  if (head.length < 2) return null;
  return RULES.find(([, test]) => test(head))?.[0] ?? null;
}

export const SIGNATURE_FORMATS: readonly FileFormat[] = RULES.map(([f]) => f);
