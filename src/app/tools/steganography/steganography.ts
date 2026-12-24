// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { unzlibSync, zlibSync } from 'fflate';

export const MAX_FILE_BYTES = 30 * 1024 * 1024;
export const MAX_PIXELS = 25_000_000;
export const PBKDF2_ITERATIONS = 600_000;

export type StegoErrorCode =
  | 'notPng' | 'unsupported' | 'corrupt' | 'tooManyPixels' | 'emptyText' | 'tooLong' | 'noMessage' | 'needPassword' | 'wrongPassword';

export class StegoError extends Error {
  constructor(readonly code: StegoErrorCode) {
    super(code);
  }
}

/** Pixel RGBA a 8 bit, non premoltiplicati. */
export interface Pixels {
  width: number;
  height: number;
  data: Uint8Array;
}

// ---------------------------------------------------------------------------
// PNG: il canvas premoltiplica l'alfa e può alterare i colori, quindi i pixel si leggono e si scrivono qui.

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export function isPng(file: Uint8Array): boolean {
  return file.length > 8 && SIGNATURE.every((b, i) => file[i] === b);
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const DEPTHS: Record<number, readonly number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

export function decodePng(file: Uint8Array): Pixels {
  if (!isPng(file)) throw new StegoError('notPng');
  const v = new DataView(file.buffer, file.byteOffset, file.byteLength);
  let header: Uint8Array | null = null;
  let palette: Uint8Array | null = null;
  let transparency: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  let at = 8;
  while (at + 12 <= file.length) {
    const length = v.getUint32(at);
    const type = String.fromCharCode(...file.subarray(at + 4, at + 8));
    if (at + 12 + length > file.length) throw new StegoError('corrupt');
    const data = file.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') header = data;
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  if (!header || header.length !== 13 || idat.length === 0) throw new StegoError('corrupt');
  const hv = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const width = hv.getUint32(0);
  const height = hv.getUint32(4);
  const [depth, color, , , interlace] = header.subarray(8);
  if (width === 0 || height === 0) throw new StegoError('corrupt');
  if (width * height > MAX_PIXELS) throw new StegoError('tooManyPixels');
  if (interlace !== 0) throw new StegoError('unsupported');
  if (!DEPTHS[color]?.includes(depth)) throw new StegoError('corrupt');
  if (color === 3 && !palette) throw new StegoError('corrupt');

  const channels = CHANNELS[color];
  const rowBytes = Math.ceil((width * channels * depth) / 8);
  const bpp = Math.max(1, (channels * depth) >> 3);
  const packed = new Uint8Array(idat.reduce((n, c) => n + c.length, 0));
  let offset = 0;
  for (const c of idat) {
    packed.set(c, offset);
    offset += c.length;
  }
  const expected = (rowBytes + 1) * height;
  let raw: Uint8Array;
  try {
    raw = unzlibSync(packed, { out: new Uint8Array(expected) });
  } catch {
    throw new StegoError('corrupt');
  }
  if (raw.length !== expected) throw new StegoError('corrupt');

  const data = new Uint8Array(width * height * 4);
  let previous: Uint8Array = new Uint8Array(rowBytes);
  for (let y = 0; y < height; y++) {
    const start = y * (rowBytes + 1);
    const filter = raw[start];
    if (filter > 4) throw new StegoError('corrupt');
    const row = raw.subarray(start + 1, start + 1 + rowBytes);
    if (filter !== 0) {
      for (let i = 0; i < rowBytes; i++) {
        const a = i >= bpp ? row[i - bpp] : 0;
        const b = previous[i];
        const c = i >= bpp ? previous[i - bpp] : 0;
        row[i] += filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : paeth(a, b, c);
      }
    }
    previous = row;
    // campione n-esimo della riga, alla profondità originale
    const sample = (n: number): number => {
      if (depth === 8) return row[n];
      if (depth === 16) return (row[n * 2] << 8) | row[n * 2 + 1];
      const bit = n * depth;
      return (row[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
    };
    const to8 = (s: number): number => (depth === 16 ? s >> 8 : depth === 8 ? s : (s * 255) / ((1 << depth) - 1));
    const key = (i: number): number => (transparency!.length >= i * 2 + 2 ? (transparency![i * 2] << 8) | transparency![i * 2 + 1] : -1);
    for (let x = 0; x < width; x++) {
      const out = (y * width + x) * 4;
      if (color === 3) {
        const index = sample(x);
        if (index * 3 + 2 >= palette!.length) throw new StegoError('corrupt');
        data.set(palette!.subarray(index * 3, index * 3 + 3), out);
        data[out + 3] = transparency?.[index] ?? 255;
      } else if (color === 0 || color === 4) {
        const gray = sample(x * channels);
        data.fill(to8(gray), out, out + 3);
        data[out + 3] = color === 4 ? to8(sample(x * 2 + 1)) : transparency && key(0) === gray ? 0 : 255;
      } else {
        let transparent = transparency !== null;
        for (let k = 0; k < 3; k++) {
          const s = sample(x * channels + k);
          data[out + k] = to8(s);
          if (transparent && key(k) !== s) transparent = false;
        }
        data[out + 3] = color === 6 ? to8(sample(x * 4 + 3)) : transparent ? 0 : 255;
      }
    }
  }
  return { width, height, data };
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** PNG a 8 bit: RGB se tutti i pixel sono opachi, altrimenti RGBA. */
export function encodePng({ width, height, data }: Pixels): Uint8Array {
  let opaque = true;
  for (let i = 3; i < data.length && opaque; i += 4) opaque = data[i] === 255;
  const channels = opaque ? 3 : 4;
  const stride = width * channels;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    raw[start] = 1; // filtro «Sub»
    for (let x = 0; x < width; x++) {
      for (let k = 0; k < channels; k++) {
        const left = x > 0 ? data[(y * width + x - 1) * 4 + k] : 0;
        raw[start + 1 + x * channels + k] = data[(y * width + x) * 4 + k] - left;
      }
    }
  }
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  header[8] = 8;
  header[9] = opaque ? 2 : 6;
  const parts = [Uint8Array.from(SIGNATURE), chunk('IHDR', header), chunk('IDAT', zlibSync(raw, { level: 6 })), chunk('IEND', new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Messaggio: «RRST», versione, opzioni, lunghezza (32 bit), contenuto. Un bit per canale R, G, B, dal più significativo.
// I pixel del tutto trasparenti si saltano: molti programmi ne azzerano il colore.

const MAGIC = [0x52, 0x52, 0x53, 0x54];
const HEADER = 10;
const FLAG_ENCRYPTED = 1;
const SALT = 16;
const IV = 12;
const TAG = 16;
/** Byte che la cifratura toglie al testo. */
export const ENCRYPTION_OVERHEAD = SALT + IV + TAG;

/** Byte che si possono nascondere (intestazione compresa). */
function capacityBytes({ data }: Pixels): number {
  let visible = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) visible++;
  return Math.floor((visible * 3) / 8);
}

/** Byte UTF-8 di testo che ci stanno nell'immagine. */
export function textCapacity(pixels: Pixels, encrypted: boolean): number {
  return Math.max(0, capacityBytes(pixels) - HEADER - (encrypted ? ENCRYPTION_OVERHEAD : 0));
}

/** Posizioni nell'array RGBA dei canali usati, in ordine. */
function* slots(data: Uint8Array): Generator<number> {
  for (let p = 0; p < data.length; p += 4) {
    if (data[p + 3] === 0) continue;
    yield p;
    yield p + 1;
    yield p + 2;
  }
}

function writeBytes(data: Uint8Array, bytes: Uint8Array): void {
  const positions = slots(data);
  for (const byte of bytes) {
    for (let bit = 7; bit >= 0; bit--) {
      const at = positions.next().value as number;
      data[at] = (data[at] & 0xfe) | ((byte >> bit) & 1);
    }
  }
}

function readBytes(positions: Generator<number>, data: Uint8Array, count: number): Uint8Array {
  const out = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    for (let bit = 0; bit < 8; bit++) {
      const next = positions.next();
      if (next.done) throw new StegoError('noMessage');
      out[i] = (out[i] << 1) | (data[next.value] & 1);
    }
  }
  return out;
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

const header = (flags: number, length: number): Uint8Array => {
  const out = new Uint8Array(HEADER);
  out.set(MAGIC);
  out[4] = 1;
  out[5] = flags;
  new DataView(out.buffer).setUint32(6, length);
  return out;
};

/** Restituisce una copia dei pixel con il testo nascosto; con `password` il testo è cifrato con AES-256-GCM. */
export async function hideText(pixels: Pixels, text: string, password: string): Promise<Pixels> {
  if (text === '') throw new StegoError('emptyText');
  const plain = new TextEncoder().encode(text);
  if (plain.length > textCapacity(pixels, password !== '')) throw new StegoError('tooLong');
  let head: Uint8Array;
  let body: Uint8Array;
  if (password === '') {
    head = header(0, plain.length);
    body = plain;
  } else {
    const salt = crypto.getRandomValues(new Uint8Array(SALT));
    const iv = crypto.getRandomValues(new Uint8Array(IV));
    head = header(FLAG_ENCRYPTED, SALT + IV + plain.length + TAG);
    const cipher = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: head as BufferSource },
      await deriveKey(password, salt),
      plain,
    );
    body = new Uint8Array(SALT + IV + cipher.byteLength);
    body.set(salt);
    body.set(iv, SALT);
    body.set(new Uint8Array(cipher), SALT + IV);
  }
  const message = new Uint8Array(HEADER + body.length);
  message.set(head);
  message.set(body, HEADER);
  const data = pixels.data.slice();
  writeBytes(data, message);
  return { width: pixels.width, height: pixels.height, data };
}

export async function revealText(pixels: Pixels, password: string): Promise<{ text: string; encrypted: boolean }> {
  const positions = slots(pixels.data);
  const head = readBytes(positions, pixels.data, HEADER);
  const length = new DataView(head.buffer).getUint32(6);
  const flags = head[5];
  if (!MAGIC.every((b, i) => head[i] === b) || head[4] !== 1 || flags > FLAG_ENCRYPTED || length > capacityBytes(pixels) - HEADER) {
    throw new StegoError('noMessage');
  }
  const encrypted = flags === FLAG_ENCRYPTED;
  if (encrypted && length < SALT + IV + TAG) throw new StegoError('noMessage');
  if (encrypted && password === '') throw new StegoError('needPassword');
  const body = readBytes(positions, pixels.data, length);
  if (!encrypted) return { text: new TextDecoder().decode(body), encrypted };
  const key = await deriveKey(password, body.subarray(0, SALT));
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: body.subarray(SALT, SALT + IV) as BufferSource, additionalData: head as BufferSource },
      key,
      body.subarray(SALT + IV) as BufferSource,
    );
    return { text: new TextDecoder().decode(plain), encrypted };
  } catch {
    throw new StegoError('wrongPassword');
  }
}

export function outputName(name: string, suffix: string): string {
  return `${name.replace(/\.[^.]+$/, '') || 'image'}-${suffix}.png`;
}
