// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Tipi MIME comuni con le estensioni abituali (senza punto, minuscole). Ogni estensione compare una sola volta.
import type { Localized } from './http-reference.data-status';

export interface MimeType {
  type: string;
  ext: readonly string[];
  desc: Localized;
}

const t = (type: string, ext: string, it: string, en: string): MimeType => ({
  type, ext: ext === '' ? [] : ext.split(' '), desc: { it, en },
});

export const MIME_TYPES: readonly MimeType[] = [
  // testo
  t('text/plain', 'txt', 'Testo semplice.', 'Plain text.'),
  t('text/html', 'html htm', 'Pagina HTML.', 'HTML page.'),
  t('text/css', 'css', 'Foglio di stile CSS.', 'CSS stylesheet.'),
  t('text/javascript', 'js mjs', 'Codice JavaScript (sostituisce application/javascript).', 'JavaScript code (replaces application/javascript).'),
  t('text/csv', 'csv', 'Valori separati da virgola.', 'Comma-separated values.'),
  t('text/markdown', 'md markdown', 'Testo Markdown.', 'Markdown text.'),
  t('text/calendar', 'ics', 'Evento o calendario iCalendar.', 'iCalendar event or calendar.'),
  t('text/vcard', 'vcf', 'Biglietto da visita vCard.', 'vCard contact card.'),
  t('text/event-stream', '', 'Flusso di eventi del server (Server-Sent Events).', 'Server-Sent Events stream.'),
  t('text/x-python', 'py', 'Sorgente Python.', 'Python source.'),
  t('text/tab-separated-values', 'tsv', 'Valori separati da tabulazione.', 'Tab-separated values.'),
  // application: dati e documenti web
  t('application/json', 'json', 'Dati JSON: il formato più comune delle API.', 'JSON data: the most common API format.'),
  t('application/ld+json', 'jsonld', 'JSON-LD, dati strutturati collegati.', 'JSON-LD, linked structured data.'),
  t('application/geo+json', 'geojson', 'Dati geografici GeoJSON.', 'GeoJSON geographic data.'),
  t('application/manifest+json', 'webmanifest', 'Manifest di un\'app web (PWA).', 'Web app manifest (PWA).'),
  t('application/x-ndjson', 'ndjson jsonl', 'JSON a righe: un oggetto per riga.', 'Newline-delimited JSON: one object per line.'),
  t('application/xml', 'xml', 'Dati XML.', 'XML data.'),
  t('application/xhtml+xml', 'xhtml', 'Pagina XHTML.', 'XHTML page.'),
  t('application/atom+xml', 'atom', 'Feed Atom.', 'Atom feed.'),
  t('application/rss+xml', 'rss', 'Feed RSS.', 'RSS feed.'),
  t('application/yaml', 'yaml yml', 'Dati YAML (RFC 9512).', 'YAML data (RFC 9512).'),
  t('application/toml', 'toml', 'File di configurazione TOML.', 'TOML configuration file.'),
  t('application/wasm', 'wasm', 'Modulo WebAssembly.', 'WebAssembly module.'),
  t('application/x-www-form-urlencoded', '', 'Campi di un modulo codificati come query string.', 'Form fields encoded as a query string.'),
  t('multipart/form-data', '', 'Modulo con file: ogni campo è una parte separata.', 'Form with files: every field is a separate part.'),
  t('application/octet-stream', 'bin', 'Dati binari generici: il browser li scarica.', 'Generic binary data: the browser downloads it.'),
  t('application/sql', 'sql', 'Script SQL.', 'SQL script.'),
  t('application/x-sh', 'sh', 'Script di shell.', 'Shell script.'),
  t('application/x-httpd-php', 'php', 'Sorgente PHP.', 'PHP source.'),
  // documenti
  t('application/pdf', 'pdf', 'Documento PDF.', 'PDF document.'),
  t('application/rtf', 'rtf', 'Rich Text Format.', 'Rich Text Format.'),
  t('application/epub+zip', 'epub', 'Libro elettronico EPUB.', 'EPUB e-book.'),
  t('application/msword', 'doc', 'Documento Word (formato vecchio).', 'Word document (legacy format).'),
  t('application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx', 'Documento Word.', 'Word document.'),
  t('application/vnd.ms-excel', 'xls', 'Foglio Excel (formato vecchio).', 'Excel spreadsheet (legacy format).'),
  t('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx', 'Foglio Excel.', 'Excel spreadsheet.'),
  t('application/vnd.ms-powerpoint', 'ppt', 'Presentazione PowerPoint (formato vecchio).', 'PowerPoint presentation (legacy format).'),
  t('application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx', 'Presentazione PowerPoint.', 'PowerPoint presentation.'),
  t('application/vnd.oasis.opendocument.text', 'odt', 'Documento di testo OpenDocument.', 'OpenDocument text.'),
  t('application/vnd.oasis.opendocument.spreadsheet', 'ods', 'Foglio di calcolo OpenDocument.', 'OpenDocument spreadsheet.'),
  t('application/vnd.oasis.opendocument.presentation', 'odp', 'Presentazione OpenDocument.', 'OpenDocument presentation.'),
  // archivi e programmi
  t('application/zip', 'zip', 'Archivio ZIP.', 'ZIP archive.'),
  t('application/gzip', 'gz', 'Dati compressi con gzip.', 'Data compressed with gzip.'),
  t('application/x-tar', 'tar', 'Archivio tar.', 'tar archive.'),
  t('application/x-bzip2', 'bz2', 'Dati compressi con bzip2.', 'Data compressed with bzip2.'),
  t('application/x-7z-compressed', '7z', 'Archivio 7-Zip.', '7-Zip archive.'),
  t('application/vnd.rar', 'rar', 'Archivio RAR.', 'RAR archive.'),
  t('application/java-archive', 'jar', 'Archivio Java (JAR).', 'Java archive (JAR).'),
  t('application/vnd.android.package-archive', 'apk', 'Pacchetto app Android.', 'Android app package.'),
  t('application/x-msdownload', 'exe dll', 'Eseguibile o libreria Windows.', 'Windows executable or library.'),
  // immagini
  t('image/png', 'png', 'Immagine PNG, senza perdita e con trasparenza.', 'PNG image, lossless with transparency.'),
  t('image/jpeg', 'jpg jpeg', 'Fotografia JPEG, con perdita.', 'JPEG photo, lossy.'),
  t('image/gif', 'gif', 'Immagine GIF, anche animata.', 'GIF image, possibly animated.'),
  t('image/webp', 'webp', 'Immagine WebP, compressa.', 'WebP image, compressed.'),
  t('image/avif', 'avif', 'Immagine AVIF, molto compressa.', 'AVIF image, highly compressed.'),
  t('image/apng', 'apng', 'PNG animato.', 'Animated PNG.'),
  t('image/svg+xml', 'svg', 'Immagine vettoriale SVG.', 'SVG vector image.'),
  t('image/vnd.microsoft.icon', 'ico', 'Icona (favicon).', 'Icon (favicon).'),
  t('image/bmp', 'bmp', 'Bitmap Windows.', 'Windows bitmap.'),
  t('image/tiff', 'tif tiff', 'Immagine TIFF.', 'TIFF image.'),
  t('image/heic', 'heic', 'Foto HEIC (iPhone).', 'HEIC photo (iPhone).'),
  t('image/heif', 'heif', 'Immagine HEIF.', 'HEIF image.'),
  // audio
  t('audio/mpeg', 'mp3', 'Audio MP3.', 'MP3 audio.'),
  t('audio/wav', 'wav', 'Audio WAV non compresso.', 'Uncompressed WAV audio.'),
  t('audio/ogg', 'oga ogg', 'Audio Ogg (Vorbis o Opus).', 'Ogg audio (Vorbis or Opus).'),
  t('audio/webm', 'weba', 'Audio WebM.', 'WebM audio.'),
  t('audio/aac', 'aac', 'Audio AAC.', 'AAC audio.'),
  t('audio/mp4', 'm4a', 'Audio MPEG-4 (M4A).', 'MPEG-4 audio (M4A).'),
  t('audio/flac', 'flac', 'Audio FLAC senza perdita.', 'Lossless FLAC audio.'),
  t('audio/midi', 'mid midi', 'Musica MIDI.', 'MIDI music.'),
  // video
  t('video/mp4', 'mp4', 'Video MP4.', 'MP4 video.'),
  t('video/webm', 'webm', 'Video WebM.', 'WebM video.'),
  t('video/ogg', 'ogv', 'Video Ogg.', 'Ogg video.'),
  t('video/mpeg', 'mpeg mpg', 'Video MPEG.', 'MPEG video.'),
  t('video/quicktime', 'mov', 'Video QuickTime.', 'QuickTime video.'),
  t('video/x-msvideo', 'avi', 'Video AVI.', 'AVI video.'),
  t('video/x-matroska', 'mkv', 'Video Matroska.', 'Matroska video.'),
  // font
  t('font/woff', 'woff', 'Font web WOFF.', 'WOFF web font.'),
  t('font/woff2', 'woff2', 'Font web WOFF2, compresso meglio.', 'WOFF2 web font, better compressed.'),
  t('font/ttf', 'ttf', 'Font TrueType.', 'TrueType font.'),
  t('font/otf', 'otf', 'Font OpenType.', 'OpenType font.'),
  t('application/vnd.ms-fontobject', 'eot', 'Font incorporato di Internet Explorer.', 'Internet Explorer embedded font.'),
  // altro
  t('message/rfc822', 'eml', 'Messaggio di posta elettronica.', 'Email message.'),
  t('model/gltf+json', 'gltf', 'Modello 3D glTF.', 'glTF 3D model.'),
  t('model/gltf-binary', 'glb', 'Modello 3D glTF binario.', 'Binary glTF 3D model.'),
  t('application/vnd.google-earth.kml+xml', 'kml', 'Dati geografici KML.', 'KML geographic data.'),
  t('application/gpx+xml', 'gpx', 'Tracciato GPS GPX.', 'GPX GPS track.'),
];
