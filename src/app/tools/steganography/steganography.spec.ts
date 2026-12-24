// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { zlibSync } from 'fflate';
import { StegoError, crc32, decodePng, encodePng, hideText, outputName, revealText, textCapacity, type Pixels } from './steganography';

function image(width: number, height: number, alpha = 255): Pixels {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i++) data[i] = i % 4 === 3 ? alpha : (i * 37 + (i >> 5)) & 0xff;
  return { width, height, data };
}

/** PNG minimo con righe già filtrate (il CRC non è controllato in lettura). */
function png(width: number, height: number, depth: number, color: number, rows: number[], extra: [string, number[]][] = [], interlace = 0): Uint8Array {
  const chunk = (type: string, data: ArrayLike<number>): number[] => {
    const n = data.length;
    return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255, ...[...type].map((c) => c.charCodeAt(0)), ...Array.from(data), 0, 0, 0, 0];
  };
  return Uint8Array.from([
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk('IHDR', [0, 0, 0, width, 0, 0, 0, height, depth, color, 0, 0, interlace]),
    ...extra.flatMap(([type, data]) => chunk(type, data)),
    ...chunk('IDAT', zlibSync(Uint8Array.from(rows))),
    ...chunk('IEND', []),
  ]);
}

const code = (run: () => unknown): string => {
  try {
    run();
    return 'ok';
  } catch (error) {
    return error instanceof StegoError ? error.code : String(error);
  }
};
const rejected = (promise: Promise<unknown>): Promise<string> => promise.then(
  () => 'ok',
  (e: unknown) => (e instanceof StegoError ? e.code : String(e)),
);

describe('PNG', () => {
  it('calcola il CRC-32 del vettore di controllo', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('scrive e rilegge gli stessi pixel, con e senza trasparenza', () => {
    for (const pixels of [image(7, 5), image(7, 5, 128)]) {
      const file = encodePng(pixels);
      expect(file[25]).toBe(pixels.data[3] === 255 ? 2 : 6);
      expect(decodePng(file)).toEqual(pixels);
    }
  });

  it('applica i filtri Up, Average e Paeth', () => {
    // due righe di 2 pixel in scala di grigi: 10 20 / 30 45
    const rows: Record<number, number[]> = { 2: [20, 25], 3: [25, 20], 4: [20, 15] };
    for (const [filter, second] of Object.entries(rows)) {
      const { data } = decodePng(png(2, 2, 8, 0, [0, 10, 20, Number(filter), ...second]));
      expect([data[0], data[4], data[8], data[12]]).toEqual([10, 20, 30, 45]);
    }
  });

  it('legge tavolozza a 1 bit con trasparenza e 16 bit', () => {
    const palette = decodePng(png(2, 1, 1, 3, [0, 0b01000000], [['PLTE', [255, 0, 0, 0, 255, 0]], ['tRNS', [0]]]));
    expect([...palette.data]).toEqual([255, 0, 0, 0, 0, 255, 0, 255]);
    expect([...decodePng(png(1, 1, 16, 2, [0, 1, 2, 3, 4, 5, 6])).data]).toEqual([1, 3, 5, 255]);
  });

  it('rifiuta file non validi', () => {
    expect(code(() => decodePng(new Uint8Array(20)))).toBe('notPng');
    expect(code(() => decodePng(encodePng(image(4, 4)).subarray(0, 40)))).toBe('corrupt');
    expect(code(() => decodePng(png(1, 1, 8, 0, [0, 1], [], 1)))).toBe('unsupported');
    expect(code(() => decodePng(png(2, 2, 8, 0, [0, 1, 2])))).toBe('corrupt');
    expect(code(() => decodePng(png(1, 1, 3, 0, [0, 1])))).toBe('corrupt');
  });
});

describe('testo nascosto', () => {
  const text = 'Ciao, città! 🙂';

  it('si rilegge dopo il passaggio dal PNG e cambia solo il bit basso', async () => {
    const cover = image(20, 20);
    const hidden = await hideText(cover, text, '');
    expect(hidden.data.every((v, i) => Math.abs(v - cover.data[i]) <= 1 && (i % 4 !== 3 || v === cover.data[i]))).toBe(true);
    expect(await revealText(decodePng(encodePng(hidden)), '')).toEqual({ text, encrypted: false });
  });

  it('salta i pixel del tutto trasparenti', async () => {
    const cover = image(20, 20);
    for (let i = 0; i < 100; i++) cover.data[i * 4 + 3] = 0;
    const hidden = await hideText(cover, text, '');
    expect(hidden.data.subarray(0, 400)).toEqual(cover.data.subarray(0, 400));
    expect((await revealText(hidden, '')).text).toBe(text);
  });

  it('cifra con la password', async () => {
    const hidden = await hideText(image(20, 20), text, 'segreta');
    expect(await revealText(hidden, 'segreta')).toEqual({ text, encrypted: true });
    expect(await rejected(revealText(hidden, ''))).toBe('needPassword');
    expect(await rejected(revealText(hidden, 'sbagliata'))).toBe('wrongPassword');
  });

  it('rispetta la capacità', async () => {
    // 10 x 8 pixel = 240 bit = 30 byte, meno 10 di intestazione
    const cover = image(10, 8);
    expect(textCapacity(cover, false)).toBe(20);
    expect(textCapacity(cover, true)).toBe(0);
    expect((await revealText(await hideText(cover, 'a'.repeat(20), ''), '')).text).toHaveLength(20);
    expect(await rejected(hideText(cover, 'a'.repeat(21), ''))).toBe('tooLong');
    expect(await rejected(hideText(cover, '', ''))).toBe('emptyText');
  });

  it('riconosce le immagini senza messaggio', async () => {
    expect(await rejected(revealText(image(20, 20), ''))).toBe('noMessage');
    expect(await rejected(revealText(image(2, 2), ''))).toBe('noMessage');
  });

  it('propone il nome del file', () => {
    expect(outputName('foto.vacanze.jpg', 'testo')).toBe('foto.vacanze-testo.png');
    expect(outputName('.png', 'message')).toBe('image-message.png');
  });
});
