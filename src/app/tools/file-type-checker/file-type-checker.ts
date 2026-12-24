// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/**
 * Riconoscimento del tipo reale di un file dai suoi byte, confronto con l'estensione e avvisi
 * su nomi ingannevoli (doppia estensione, caratteri di direzione del testo, eseguibili camuffati).
 */
import { isOle, oleEntries, oleFormat, zipFormat, zipNames, type ByteSource } from './containers';
import { ascii, fmt, matchSignature, type FileFormat } from './signatures';

export const MAX_FILES = 100;
export const MAX_NAME = 255;
/** Quanto basta per la firma ISO 9660, che sta a 32 KiB dall'inizio. */
export const HEAD_BYTES = 64 * 1024;

export type NameWarning = 'bidi' | 'double' | 'spaces' | 'trailing' | 'runnable';
export type Warning = NameWarning | 'disguised' | 'macro';
export type Verdict = 'match' | 'mismatch' | 'noext' | 'unknown' | 'empty';

/** Estensioni che il sistema operativo esegue o interpreta con un doppio clic. */
const RUNNABLE = new Set(
  'exe scr com pif cpl msi msp bat cmd ps1 psm1 vbs vbe js jse wsf wsh hta lnk reg jar apk app sh command dmg pkg deb rpm appimage iso img docm xlsm pptm chm url scf inf msc gadget application'.split(' '),
);
/** Estensioni che sembrano documenti innocui. */
const HARMLESS = new Set('pdf doc docx xls xlsx ppt pptx odt ods odp rtf txt csv jpg jpeg png gif bmp webp heic mp3 mp4 avi mov zip rar 7z html htm'.split(' '));
/** Estensioni di file di puro testo: il loro contenuto non ha una firma. */
const TEXT_EXTS = new Set(
  ('txt text md markdown csv tsv log json jsonl ndjson yaml yml toml ini cfg conf env properties xml html htm xhtml svg css scss sass less js mjs cjs jsx ts tsx py rb php pl lua go rs java kt c h cpp hpp cc cs swift sql sh bash zsh fish bat cmd ps1 psm1 vbs vbe jse wsf hta reg inf url scf ics vcf eml pem crt cer key pub csr asc srt vtt tex rst adoc diff patch gpx kml obj stl gcode m3u m3u8 pls nfo gitignore gitattributes editorconfig lock map vue svelte dockerfile makefile').split(' '),
);

/** Estensione in minuscolo, senza punto; vuota per «file» e «.nascosto». Spazi e punti finali non contano, come in Windows. */
export function extensionOf(name: string): string {
  const clean = name.replace(/[\s.]+$/, '');
  const dot = clean.lastIndexOf('.');
  return dot > 0 ? clean.slice(dot + 1).toLowerCase() : '';
}

const BIDI = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** Nome con i caratteri di direzione resi visibili, così l'ordine mostrato è quello reale. */
export function visibleName(name: string): string {
  return name.replace(BIDI, (c) => `[U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}]`);
}

/** Avvisi che dipendono solo dal nome. */
export function analyzeName(name: string): NameWarning[] {
  const out: NameWarning[] = [];
  const ext = extensionOf(name);
  const runnable = RUNNABLE.has(ext);
  if (name.search(BIDI) >= 0) out.push('bidi');
  const parts = name.replace(/[\s.]+$/, '').split('.');
  if (runnable && parts.length > 2 && HARMLESS.has(parts[parts.length - 2].trim().toLowerCase())) out.push('double');
  if (/\s{4,}\.[^.]*$|\s{8,}/.test(name)) out.push('spaces');
  if (/[\s.]$/.test(name) && ext) out.push('trailing');
  if (runnable) out.push('runnable');
  return out;
}

const TEXT = fmt('text', 'Text', 'text', 'txt');
const SCRIPT = fmt('script', 'Script (#!)', 'executable', 'sh bash zsh py rb pl js mjs cjs ts php lua command run fish awk');
/** Inizio del testo (dopo spazi e BOM) → formato. */
const TEXT_FORMATS: readonly (readonly [RegExp, FileFormat])[] = [
  [/^#!/, SCRIPT],
  [/^<!doctype html|^<html[\s>]/i, fmt('html', 'HTML', 'text', 'html htm xhtml')],
  [/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*|<!doctype svg[^>]*>\s*)*<svg[\s>]/i, fmt('svg', 'SVG', 'image', 'svg')],
  [/^<\?xml/, fmt('xml', 'XML', 'text', 'xml xsd xsl xslt plist kml gpx rss atom config csproj')],
  [/^<\?php/i, fmt('php', 'PHP', 'text', 'php phtml')],
  [/^BEGIN:VCALENDAR/i, fmt('ics', 'iCalendar', 'text', 'ics ifb')],
  [/^BEGIN:VCARD/i, fmt('vcf', 'vCard', 'text', 'vcf vcard')],
  [/^-----BEGIN [A-Z0-9 ]+-----/, fmt('pem', 'PEM', 'text', 'pem crt cer key csr pub asc')],
  [/^(Windows Registry Editor|REGEDIT4)/, fmt('reg', 'Windows Registry', 'text', 'reg')],
  [/^[{[]\s*(["{[\]}\d-]|true|false|null)/, fmt('json', 'JSON', 'text', 'json geojson webmanifest map har ipynb')],
];

/** Il testo dei primi byte, o null se sembrano binari. */
export function decodeText(head: Uint8Array, complete: boolean): string | null {
  const utf16 = head[0] === 0xff && head[1] === 0xfe ? 'utf-16le' : head[0] === 0xfe && head[1] === 0xff ? 'utf-16be' : null;
  let text: string;
  try {
    // con `stream` un carattere tagliato a metà dalla lettura parziale non è un errore
    text = new TextDecoder(utf16 ?? 'utf-8', { fatal: true }).decode(head, { stream: !complete });
  } catch {
    return null;
  }
  // eslint-disable-next-line no-control-regex
  return /[\u0000-\u0008\u000b\u000e-\u001a\u001c-\u001f]/.test(text) ? null : text;
}

export interface Detection {
  format: FileFormat | null;
  macro: boolean;
}

export async function detect(src: ByteSource): Promise<Detection> {
  const head = await src.read(0, HEAD_BYTES);
  let macro = false;
  let format: FileFormat | null = null;
  if (ascii(head, 0, 'PK\x03\x04') || ascii(head, 0, 'PK\x05\x06')) {
    format = zipFormat(head, await zipNames(src, head));
    macro = ['docm', 'xlsm', 'pptm'].includes(format.id);
  } else if (isOle(head)) {
    const { names, rootClass } = await oleEntries(src, head);
    ({ format, macro } = oleFormat(names, rootClass));
  } else {
    format = matchSignature(head);
    // il blocco «koly» di un DMG sta negli ultimi 512 byte, e l'inizio può sembrare altro
    if (src.size >= 512 && ascii(await src.read(src.size - 512, src.size - 508), 0, 'koly')) {
      format = fmt('dmg', 'Apple disk image (DMG)', 'executable', 'dmg');
    }
    if (!format) {
      const text = decodeText(head, head.length >= src.size);
      if (text !== null && head.length) {
        const start = text.trimStart().slice(0, 2048);
        format = TEXT_FORMATS.find(([re]) => re.test(start))?.[1] ?? TEXT;
      }
    }
  }
  return { format, macro };
}

export interface FileReport {
  name: string;
  size: number;
  ext: string;
  format: FileFormat | null;
  verdict: Verdict;
  warnings: Warning[];
}

export function judge(name: string, size: number, { format, macro }: Detection): FileReport {
  const ext = extensionOf(name);
  const warnings: Warning[] = analyzeName(name);
  let verdict: Verdict;
  if (!size) verdict = 'empty';
  else if (!format) verdict = 'unknown';
  else if (!ext) verdict = 'noext';
  else {
    const isText = format.kind === 'text' || format.id === 'svg' || format.id === 'script';
    // le librerie Linux portano la versione dopo «.so»
    const versioned = format.id === 'elf' && /\.so(\.\d+)+$/i.test(name);
    verdict = versioned || format.exts.includes(ext) || (isText && TEXT_EXTS.has(ext)) ? 'match' : 'mismatch';
  }
  if (format?.kind === 'executable' && verdict === 'mismatch') warnings.unshift('disguised');
  if (macro) warnings.push('macro');
  return { name, size, ext, format, verdict, warnings };
}

export async function inspect(src: ByteSource, name: string): Promise<FileReport> {
  return judge(name, src.size, await detect(src));
}

/** Sorgente di byte su un File o Blob: legge solo i pezzi richiesti. */
export function blobSource(blob: Blob): ByteSource {
  return { size: blob.size, read: async (start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer()) };
}
