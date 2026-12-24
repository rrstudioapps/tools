// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { analyzeName, blobSource, detect, extensionOf, inspect, judge, visibleName } from './file-type-checker';
import { SIGNATURE_FORMATS } from './signatures';

const enc = new TextEncoder();
const le = (v: number, n: number): number[] => Array.from({ length: n }, (_, i) => (v >>> (8 * i)) & 0xff);
const chars = (s: string): number[] => [...enc.encode(s)];
const src = (data: number[] | string | Uint8Array) =>
  blobSource(new Blob([(typeof data === 'string' ? enc.encode(data) : new Uint8Array(data)) as BlobPart]));
const id = async (data: number[] | string | Uint8Array) => (await detect(src(data))).format?.id ?? null;

/** ZIP minimo senza compressione: intestazioni locali, directory centrale e record di fine. */
function zip(entries: [string, string][]): Uint8Array {
  const local: number[] = [];
  const central: number[] = [];
  for (const [name, content] of entries) {
    const n = chars(name);
    const c = chars(content);
    const offset = local.length;
    local.push(...chars('PK\x03\x04'), ...le(20, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(0, 4), ...le(c.length, 4), ...le(c.length, 4), ...le(n.length, 2), ...le(0, 2), ...n, ...c);
    central.push(...chars('PK\x01\x02'), ...le(20, 2), ...le(20, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(0, 4), ...le(c.length, 4), ...le(c.length, 4), ...le(n.length, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 2), ...le(0, 4), ...le(offset, 4), ...n);
  }
  const end = [...chars('PK\x05\x06'), ...le(0, 2), ...le(0, 2), ...le(entries.length, 2), ...le(entries.length, 2), ...le(central.length, 4), ...le(local.length, 4), ...le(0, 2)];
  return new Uint8Array([...local, ...central, ...end]);
}

/** OLE2 minimo: intestazione, settore 0 con la FAT, settore 1 con la directory. */
function ole(names: string[], rootClass = 0): Uint8Array {
  const out = new Uint8Array(512 * 3);
  const put = (at: number, values: number[]) => out.set(values, at);
  put(0, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  put(30, le(9, 2));
  put(48, le(1, 4));
  put(76, le(0, 4));
  put(512, [...le(0xfffffffd, 4), ...le(0xfffffffe, 4)]);
  ['Root Entry', ...names].forEach((name, i) => {
    const at = 1024 + i * 128;
    put(at, [...name].flatMap((c) => le(c.charCodeAt(0), 2)));
    put(at + 64, le((name.length + 1) * 2, 2));
    out[at + 66] = i === 0 ? 5 : 2;
    if (i === 0) put(at + 80, le(rootClass, 4));
  });
  return out;
}

const pad = (head: number[], length = 64): number[] => [...head, ...Array<number>(Math.max(0, length - head.length)).fill(0)];

describe('file-type-checker', () => {
  it('conosce più di 60 formati', () => {
    expect(new Set(SIGNATURE_FORMATS.map((f) => f.id)).size).toBeGreaterThan(60);
  });

  it('riconosce le firme comuni', async () => {
    expect(await id(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
    expect(await id(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
    expect(await id('GIF89a....')).toBe('gif');
    expect(await id('%PDF-1.7\n')).toBe('pdf');
    expect(await id(pad(chars('RIFF\0\0\0\0WEBP')))).toBe('webp');
    expect(await id(pad(chars('RIFF\0\0\0\0WAVE')))).toBe('wav');
    expect(await id(pad([0, 0, 0, 24, ...chars('ftypisom')]))).toBe('mp4');
    expect(await id(pad([0, 0, 0, 24, ...chars('ftypheic')]))).toBe('heic');
    expect(await id(pad([0x1a, 0x45, 0xdf, 0xa3, ...chars('\x42\x82webm')]))).toBe('webm');
    expect(await id(pad(chars('MZ')))).toBe('exe');
    expect(await id(pad(chars('\x7fELF')))).toBe('elf');
    expect(await id(pad([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2]))).toBe('macho-fat');
    expect(await id(pad([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 0x41]))).toBe('class');
    expect(await id(pad([0xff, 0xfb, 0x90]))).toBe('mp3');
    expect(await id(pad([0xff, 0xf1, 0x50]))).toBe('aac');
    const tar = new Uint8Array(512);
    tar.set(chars('ustar'), 257);
    expect(await id(tar)).toBe('tar');
    const iso = new Uint8Array(34000);
    iso.set(chars('CD001'), 32769);
    expect(await id(iso)).toBe('iso');
    const dmg = new Uint8Array(1024);
    dmg.set(chars('koly'), 512);
    expect(await id(dmg)).toBe('dmg');
  });

  it('distingue i formati dentro uno ZIP', async () => {
    const office = (dir: string, extra: [string, string][] = []) => zip([['[Content_Types].xml', '<x/>'], [dir, 'x'], ...extra]);
    expect(await id(office('word/document.xml'))).toBe('docx');
    expect(await id(office('xl/workbook.xml'))).toBe('xlsx');
    expect(await id(office('ppt/presentation.xml'))).toBe('pptx');
    expect(await id(office('word/document.xml', [['word/vbaProject.bin', 'x']]))).toBe('docm');
    expect((await detect(src(office('xl/workbook.xml', [['xl/vbaProject.bin', 'x']])))).macro).toBe(true);
    expect(await id(zip([['mimetype', 'application/vnd.oasis.opendocument.text'], ['content.xml', 'x']]))).toBe('odt');
    expect(await id(zip([['mimetype', 'application/epub+zip']]))).toBe('epub');
    expect(await id(zip([['META-INF/MANIFEST.MF', 'x'], ['a/B.class', 'x']]))).toBe('jar');
    expect(await id(zip([['AndroidManifest.xml', 'x'], ['classes.dex', 'x']]))).toBe('apk');
    expect(await id(zip([['AndroidManifest.xml', 'x'], ['classes.jar', 'x']]))).toBe('zip');
    expect(await id(zip([['foto.jpg', 'x']]))).toBe('zip');
    // archivio troncato: resta il nome della prima voce
    expect(await id(zip([['META-INF/MANIFEST.MF', 'x']]).slice(0, 55))).toBe('jar');
  });

  it('distingue i formati OLE2', async () => {
    expect(await id(ole(['WordDocument']))).toBe('doc');
    expect(await id(ole(['Workbook']))).toBe('xls');
    expect(await id(ole(['PowerPoint Document']))).toBe('ppt');
    expect(await id(ole(['__substg1.0_0037001F']))).toBe('msg');
    expect(await id(ole([], 0x000c1084))).toBe('msi');
    expect(await id(ole(['Altro']))).toBe('ole');
    expect((await detect(src(ole(['Workbook', '_VBA_PROJECT_CUR'])))).macro).toBe(true);
    expect(await id(ole(['WordDocument']).slice(0, 100))).toBe('ole');
  });

  it('riconosce i testi dal loro inizio', async () => {
    expect(await id('ciao, mondo\n')).toBe('text');
    expect(await id('  <!DOCTYPE html><p>')).toBe('html');
    expect(await id('<?xml version="1.0"?>\n<svg xmlns="x">')).toBe('svg');
    expect(await id('<?xml version="1.0"?><a/>')).toBe('xml');
    expect(await id('#!/bin/sh\necho')).toBe('script');
    expect(await id('{"a": 1}')).toBe('json');
    expect(await id('-----BEGIN CERTIFICATE-----')).toBe('pem');
    expect(await id([1, 2, 3, 4, 5])).toBeNull();
    expect(await id([0xc3, 0x28, 0x41])).toBeNull();
  });

  it('legge l\'estensione', () => {
    expect(extensionOf('a.TAR.Gz')).toBe('gz');
    expect(extensionOf('.gitignore')).toBe('');
    expect(extensionOf('README')).toBe('');
    expect(extensionOf('a.exe. ')).toBe('exe');
  });

  it('segnala i nomi ingannevoli', () => {
    expect(analyzeName('fattura.pdf.exe')).toEqual(['double', 'runnable']);
    expect(analyzeName('gnp.\u202efdp.exe')).toContain('bidi');
    expect(analyzeName('foto.jpg          .scr')).toEqual(['double', 'spaces', 'runnable']);
    expect(analyzeName('setup.exe.')).toEqual(['trailing', 'runnable']);
    expect(analyzeName('relazione.v2.pdf')).toEqual([]);
    expect(analyzeName('jquery.min.js')).toEqual(['runnable']);
    expect(visibleName('a\u202egpj.exe')).toBe('a[U+202E]gpj.exe');
  });

  it('confronta contenuto ed estensione', async () => {
    const exe = await inspect(src(pad(chars('MZ'))), 'foto.jpg');
    expect([exe.verdict, exe.warnings]).toEqual(['mismatch', ['disguised']]);
    expect((await inspect(src('%PDF-1.4'), 'a.PDF')).verdict).toBe('match');
    expect((await inspect(src('{"a":1}'), 'a.js')).verdict).toBe('match');
    expect((await inspect(src('testo'), 'a.pdf')).verdict).toBe('mismatch');
    expect((await inspect(src('#!/bin/sh'), 'script')).verdict).toBe('noext');
    expect((await inspect(src('#!/bin/sh'), 'a.txt')).verdict).toBe('match');
    expect((await inspect(src(pad(chars('\x7fELF'))), 'libz.so.1.3')).verdict).toBe('match');
    expect((await inspect(src(''), 'a.pdf')).verdict).toBe('empty');
    expect(judge('a.bin', 4, { format: null, macro: false }).verdict).toBe('unknown');
  });
});
