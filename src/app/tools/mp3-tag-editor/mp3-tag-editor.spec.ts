// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  Mp3Error, concat, decodeString, deunsync, encodeString, fileName, genreName, imageType, readMp3, readPicture, uniqueNames,
  writeMp3, writeV1, type Fields,
} from './mp3-tag-editor';
import { M3T_DICTIONARIES } from './mp3-tag-editor.i18n';

const chars = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
/** Un frame MPEG-1 layer III seguito da byte qualsiasi, compresi FF 00 che non vanno toccati. */
const AUDIO = Uint8Array.from([0xff, 0xfb, 0x90, 0x64, 1, 2, 3, 0xff, 0x00, 0xff, 0xe0, 9, 8, 7]);
const sync = (n: number): number[] => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const be = (n: number): number[] => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const tag = (version: number, body: number[], flags = 0): number[] => [...chars('ID3'), version, 0, flags, ...sync(body.length), ...body];
const f3 = (id: string, data: number[], format = 0): number[] => [...chars(id), ...be(data.length), 0, format, ...data];
const f4 = (id: string, data: number[], format = 0): number[] => [...chars(id), ...sync(data.length), 0, format, ...data];
const f2 = (id: string, data: number[]): number[] => [...chars(id), 0, (data.length >> 8) & 255, data.length & 255, ...data];
const text = (s: string): number[] => [0, ...chars(s)];
const file = (head: number[], tail: number[] = []): Uint8Array => concat([head, AUDIO, tail]);
const empty: Fields = { title: '', artist: '', album: '', year: '', track: '', genre: '', comment: '' };
const code = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return (e as Mp3Error).code;
  }
  return '';
};
const PNG = [0x89, ...chars('PNG'), 13, 10, 26, 10, 0, 0];

describe('lettura', () => {
  it('v2.3 con UTF-16, commento e copertina', () => {
    const body = [
      ...f3('TIT2', [1, ...encodeString('Città 🎵', 3)]),
      ...f3('TCON', text('(17)')),
      ...f3('COMM', [0, ...chars('ita'), 0, ...chars('ciao')]),
      ...f3('APIC', [0, ...chars('image/png'), 0, 3, 0, ...PNG]),
      0, 0, 0, 0,
    ];
    const mp3 = readMp3(file(tag(3, body)));
    expect(mp3.version).toBe(3);
    expect(mp3.fields).toMatchObject({ title: 'Città 🎵', genre: 'Rock', comment: 'ciao' });
    expect([...mp3.cover!.data]).toEqual(PNG);
    expect(mp3.audio).toEqual(AUDIO);
  });
  it('v2.2 con nomi di tre lettere e PIC', () => {
    const body = [...f2('TT2', text('Uno')), ...f2('TYE', text('1999')), ...f2('PIC', [0, ...chars('PNG'), 3, 0, ...PNG]), ...f2('ZZZ', [1])];
    const mp3 = readMp3(file(tag(2, body)));
    expect(mp3.fields).toMatchObject({ title: 'Uno', year: '1999' });
    expect(mp3.cover!.mime).toBe('image/png');
    expect(mp3.lost).toEqual(['ZZZ']);
  });
  it('v2.4: syncsafe, UTF-8 con più valori e desincronizzazione per frame', () => {
    const long = 'x'.repeat(200);
    const body = [
      ...f4('TIT2', [3, ...new TextEncoder().encode(long)]),
      ...f4('TPE1', [3, 65, 0, 66]),
      ...f4('PRIV', [0xff, 0x00, 0x00, 5], 0x02),
      ...f4('TALB', [0, 0, 0, 3, 0, 65, 66], 0x01),
    ];
    const mp3 = readMp3(file(tag(4, body)));
    expect(mp3.fields).toMatchObject({ title: long, artist: 'A / B', album: 'AB' });
    expect([...mp3.frames.find((f) => f.id === 'PRIV')!.data]).toEqual([0xff, 0x00, 5]);
  });
  it('v2.4 con dimensioni non syncsafe: nessun frame si perde in silenzio', () => {
    const wrong = (id: string, data: number[]): number[] => [...chars(id), ...be(data.length), 0, 0, ...data];
    // 256 + 16 byte: letto come syncsafe sarebbe 144 e cadrebbe su uno zero, come se fosse riempimento
    const body = [...wrong('PRIV', new Array<number>(272).fill(0)), ...wrong('TIT2', text('Dopo')), ...wrong('PRIV', new Array<number>(200).fill(1)), 0, 0];
    const mp3 = readMp3(file(tag(4, body)));
    expect(mp3.fields.title).toBe('Dopo');
    expect(mp3.frames.map((f) => f.data.length)).toEqual([272, 5, 200]);
    expect(code(() => readMp3(file(tag(3, [...f3('TIT2', text('Uno')), 0, 0, 7]))))).toBe('badTag');
  });
  it('desincronizzazione di tutto il tag v2.3 e intestazioni estese', () => {
    const raw = f3('TIT2', [0, 0xff, 0x41]);
    const unsynced = [...raw.slice(0, -1), 0, 0x41];
    expect(readMp3(file(tag(3, unsynced, 0x80))).fields.title).toBe('ÿA');
    const ext3 = [...be(6), 0, 0, 0, 0, 0, 0, ...f3('TIT2', text('E3'))];
    expect(readMp3(file(tag(3, ext3, 0x40))).fields.title).toBe('E3');
    const ext4 = [...sync(6), 1, 0, ...f4('TIT2', text('E4'))];
    expect(readMp3(file(tag(4, ext4, 0x40))).fields.title).toBe('E4');
    expect([...deunsync(Uint8Array.from([0xff, 0, 0, 0xff, 0]))]).toEqual([0xff, 0, 0xff]);
  });
  it('ID3v1.1, anche da solo', () => {
    const v1 = writeV1({ ...empty, title: 'Vecchia', track: '7', genre: 'jazz', comment: 'nota' });
    expect(v1[126]).toBe(7);
    expect(v1[127]).toBe(8);
    const mp3 = readMp3(concat([AUDIO, v1]));
    expect(mp3.version).toBeNull();
    expect(mp3.fields).toMatchObject({ title: 'Vecchia', track: '7', genre: 'Jazz', comment: 'nota' });
    expect(mp3.audio).toEqual(AUDIO);
  });
  it('rifiuta i file rovinati', () => {
    expect(code(() => readMp3(Uint8Array.from(chars('non sono un mp3'))))).toBe('notMp3');
    expect(code(() => readMp3(Uint8Array.from([...chars('ID3'), 3, 0, 0, 0, 0, 1, 0, 1, 2])))).toBe('truncated');
    expect(code(() => readMp3(file(tag(5, []))))).toBe('version');
    expect(code(() => readMp3(file(tag(2, [], 0x40))))).toBe('compressedTag');
    expect(code(() => readMp3(file(tag(3, [...chars('TIT2'), ...be(999), 0, 0, 1]))))).toBe('badTag');
    expect(code(() => readMp3(file(tag(3, [...chars('ti!2'), ...be(1), 0, 0, 1]))))).toBe('badTag');
  });
});

describe('scrittura', () => {
  const source = file(
    tag(3, [...f3('TIT2', text('Titolo')), ...f3('TYER', text('2001')), ...f3('TDAT', text('2412')), ...f3('PRIV', [1, 2, 3]), ...f3('RVAD', [4]), ...f3('GEOB', [9, 9], 0x40)]),
    [...writeV1({ ...empty, title: 'Titolo' })],
  );
  it('l\'audio resta identico byte per byte in ogni combinazione', () => {
    const mp3 = readMp3(source);
    for (const version of [3, 4] as const) {
      for (const v1 of ['keep', 'add', 'remove'] as const) {
        const out = writeMp3(mp3, { fields: { ...mp3.fields, title: 'Nuovo è 🎸', artist: 'Lei' } }, version, v1).bytes;
        const back = readMp3(out);
        expect(back.audio).toEqual(AUDIO);
        expect(back.version).toBe(version);
        expect(back.fields).toMatchObject({ title: 'Nuovo è 🎸', artist: 'Lei', year: '2001-12-24' });
        expect(back.v1 === null).toBe(v1 === 'remove');
      }
    }
  });
  it('conserva i frame sconosciuti e dice quali non passano di versione', () => {
    const mp3 = readMp3(source);
    const same = writeMp3(mp3, { fields: mp3.fields }, 3, 'keep');
    expect(same.dropped).toEqual([]);
    expect(same.bytes).toEqual(source);
    const v4 = writeMp3(mp3, { fields: mp3.fields }, 4, 'keep');
    expect(v4.dropped).toEqual(['RVAD', 'GEOB']);
    expect(readMp3(v4.bytes).frames.map((f) => f.id)).toEqual(['TIT2', 'PRIV', 'TDRC']);
  });
  it('da v2.4 a v2.3 ricodifica l\'UTF-8 in UTF-16', () => {
    const body = [
      ...f4('TIT2', [3, ...new TextEncoder().encode('Però')]),
      ...f4('TXXX', [3, 65, 0, 66]),
      ...f4('COMM', [3, ...chars('ita'), 120, 0, 121]),
      ...f4('TCON', [3, ...chars('17')]),
    ];
    const out = readMp3(writeMp3(readMp3(file(tag(4, body))), { fields: { ...empty, title: 'Però', genre: 'Rock' } }, 3, 'keep').bytes);
    expect(out.fields).toMatchObject({ title: 'Però', genre: 'Rock' });
    expect(out.frames.every((f) => f.data[0] === 1)).toBe(true);
    expect(decodeString(out.frames.find((f) => f.id === 'TXXX')!.data.subarray(1), 1)).toBe('A\u0000B');
  });
  it('mette, cambia e toglie la copertina; svuota i campi', () => {
    const mp3 = readMp3(file([]));
    const withCover = readMp3(writeMp3(mp3, { fields: { ...empty, comment: 'c' }, cover: { mime: 'image/png', data: Uint8Array.from(PNG) } }, 4, 'keep').bytes);
    expect(readPicture(withCover.frames.find((f) => f.id === 'APIC')!.data).type).toBe(3);
    expect([...withCover.cover!.data]).toEqual(PNG);
    const bare = writeMp3(withCover, { fields: empty, cover: null }, 4, 'keep');
    expect(bare.bytes).toEqual(AUDIO);
  });
});

describe('contorno', () => {
  it('nomi dei file', () => {
    const f = { ...empty, track: '3/12', artist: 'AC/DC', title: 'Thunder' };
    expect(fileName('{track} - {artist} - {title}', f, 'x.mp3')).toBe('03 - AC_DC - Thunder.mp3');
    expect(fileName('{track} - {title}', { ...empty, title: 'Solo' }, 'x.mp3')).toBe('Solo.mp3');
    expect(fileName('{title}', empty, 'x.mp3')).toBe('x.mp3');
    expect(fileName('', f, 'x.mp3')).toBe('x.mp3');
    expect(uniqueNames(['a.mp3', 'A.mp3', 'a.mp3'])).toEqual(['a.mp3', 'A (2).mp3', 'a (3).mp3']);
  });
  it('generi e immagini', () => {
    expect([genreName('(17)'), genreName('(4)Eurodisco'), genreName('125'), genreName('Vario')]).toEqual(['Rock', 'Eurodisco', 'Dance Hall', 'Vario']);
    expect(imageType(Uint8Array.from(PNG))).toBe('image/png');
    expect(imageType(Uint8Array.from([0xff, 0xd8, 0xff]))).toBe('image/jpeg');
    expect(imageType(Uint8Array.from([1, 2]))).toBeNull();
  });
  it('le due lingue hanno le stesse chiavi', () => {
    expect(Object.keys(M3T_DICTIONARIES.en).sort()).toEqual(Object.keys(M3T_DICTIONARIES.it).sort());
  });
});
