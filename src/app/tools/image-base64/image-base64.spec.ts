// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { MAX_IMAGE_BYTES, base64Length, buildSnippets, decodeImageText, detectImageMime, encodeImage, extensionFor, formatBytes, overheadPercent, readDimensions, toDataUrl } from './image-base64';

const png = (w = 3, h = 2) => {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const dv = new DataView(b.buffer);
  dv.setUint32(16, w);
  dv.setUint32(20, h);
  return b;
};
const ascii = (s: string) => new TextEncoder().encode(s);

describe('detectImageMime', () => {
  it('riconosce i formati dai magic bytes', () => {
    expect(detectImageMime(png())).toBe('image/png');
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0]))).toBe('image/jpeg');
    expect(detectImageMime(ascii('GIF89a\x01\x00\x01\x00'))).toBe('image/gif');
    expect(detectImageMime(ascii('RIFF\x00\x00\x00\x00WEBPVP8 '))).toBe('image/webp');
    expect(detectImageMime(ascii('\x00\x00\x00\x1cftypavif'))).toBe('image/avif');
    expect(detectImageMime(new Uint8Array([0, 0, 1, 0, 1, 0, 0, 0]))).toBe('image/x-icon');
  });
  it('riconosce SVG, anche con prologo XML e commenti', () => {
    expect(detectImageMime(ascii('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBe('image/svg+xml');
    expect(detectImageMime(ascii('﻿<?xml version="1.0"?>\n<!-- c -->\n<svg viewBox="0 0 1 1"/>'))).toBe('image/svg+xml');
  });
  it('rifiuta ciò che non è un\'immagine', () => {
    expect(detectImageMime(ascii('ciao mondo'))).toBeNull();
    expect(detectImageMime(ascii('<html><svg>'))).toBeNull();
    expect(detectImageMime(new Uint8Array())).toBeNull();
    expect(detectImageMime(ascii('RIFF\x00\x00\x00\x00WAVE'))).toBeNull();
  });
});

describe('readDimensions', () => {
  it('PNG', () => expect(readDimensions(png(640, 480), 'image/png')).toEqual({ width: 640, height: 480 }));
  it('GIF', () => expect(readDimensions(ascii('GIF89a\x10\x00\x20\x00'), 'image/gif')).toEqual({ width: 16, height: 32 }));
  it('JPEG: cerca il marcatore SOF', () => {
    const b = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0, 0, 0xff, 0xc0, 0x00, 0x0b, 8, 0x00, 0x20, 0x00, 0x30, 1, 0, 0]);
    expect(readDimensions(b, 'image/jpeg')).toEqual({ width: 48, height: 32 });
  });
  it('JPEG corrotto: null', () => expect(readDimensions(new Uint8Array([0xff, 0xd8, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), 'image/jpeg')).toBeNull());
  it('WebP non gestito: null', () => expect(readDimensions(ascii('RIFF\x00\x00\x00\x00WEBPVP8 '), 'image/webp')).toBeNull());
});

describe('dimensioni e formati', () => {
  it('base64Length e sovraccarico del 33%', () => {
    expect(base64Length(0)).toBe(0);
    expect(base64Length(1)).toBe(4);
    expect(base64Length(3)).toBe(4);
    expect(base64Length(4)).toBe(8);
    expect(overheadPercent(3000, base64Length(3000))).toBe(33.3);
    expect(overheadPercent(0, 0)).toBe(0);
  });
  it('formatBytes', () => {
    expect(formatBytes(500)).toBe('500 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB');
  });
  it('extensionFor', () => {
    expect(extensionFor('image/jpeg')).toBe('jpg');
    expect(extensionFor('image/boh')).toBe('bin');
  });
});

describe('encodeImage / decodeImageText', () => {
  it('andata e ritorno con data URL', () => {
    const src = png(5, 7);
    const enc = encodeImage(src);
    expect(enc.mime).toBe('image/png');
    expect(enc.dataUrl.startsWith('data:image/png;base64,iVBOR')).toBe(true);
    const dec = decodeImageText(enc.dataUrl);
    expect(Array.from(dec.bytes)).toEqual(Array.from(src));
    expect(dec.declaredMime).toBeNull();
  });
  it('accetta Base64 puro, con a capo e spazi', () => {
    const enc = encodeImage(png());
    const spaced = enc.base64.replace(/(.{8})/g, '$1\n  ');
    expect(decodeImageText(spaced).mime).toBe('image/png');
  });
  it('segnala un tipo dichiarato diverso da quello reale', () => {
    const enc = encodeImage(png());
    const dec = decodeImageText(toDataUrl('image/jpeg', enc.base64));
    expect(dec.mime).toBe('image/png');
    expect(dec.declaredMime).toBe('image/jpeg');
  });
  it('errori: vuoto, non Base64, data URL non Base64, non immagine, troppo grande', () => {
    expect(() => decodeImageText('   ')).toThrowError(expect.objectContaining({ code: 'empty' }));
    expect(() => decodeImageText('abc!def')).toThrowError(expect.objectContaining({ code: 'chars' }));
    expect(() => decodeImageText('A')).toThrowError(expect.objectContaining({ code: 'length' }));
    expect(() => decodeImageText('data:image/svg+xml,%3Csvg%3E')).toThrowError(expect.objectContaining({ code: 'dataurl' }));
    expect(() => decodeImageText('data:image/png;base64')).toThrowError(expect.objectContaining({ code: 'dataurl' }));
    expect(() => decodeImageText(btoa('solo testo'))).toThrowError(expect.objectContaining({ code: 'notImage' }));
    expect(() => decodeImageText('A'.repeat(MAX_IMAGE_BYTES * 2))).toThrowError(expect.objectContaining({ code: 'tooLong' }));
  });
  it('encodeImage rifiuta vuoto, non immagini e file oltre il limite', () => {
    expect(() => encodeImage(new Uint8Array())).toThrowError(expect.objectContaining({ code: 'empty' }));
    expect(() => encodeImage(ascii('testo'))).toThrowError(expect.objectContaining({ code: 'notImage' }));
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(png());
    expect(() => encodeImage(big)).toThrowError(expect.objectContaining({ code: 'tooBig' }));
  });
});

describe('buildSnippets', () => {
  it('genera HTML, CSS e Markdown', () => {
    const s = buildSnippets('data:image/png;base64,AAAA', 'logo');
    expect(s.html).toBe('<img src="data:image/png;base64,AAAA" alt="logo">');
    expect(s.css).toBe('background-image: url("data:image/png;base64,AAAA");');
    expect(s.markdown).toBe('![logo](data:image/png;base64,AAAA)');
  });
  it('ripulisce il testo alternativo', () => {
    expect(buildSnippets('data:x', 'a"<b>[c]').html).toBe('<img src="data:x" alt="a b c">');
    expect(buildSnippets('data:x', '').html).toContain('alt="image"');
  });
});
