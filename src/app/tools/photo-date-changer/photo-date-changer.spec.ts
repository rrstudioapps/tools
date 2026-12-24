// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { minimalTiff } from '../exif-viewer/exif-clean';
import { buildJpeg, sampleEntries, type Entry } from '../exif-viewer/exif-fixtures';
import { jpegSegments, parseTiff } from '../exif-viewer/exif-parser';
import {
  DateError, OFFSETS, dateFromName, formatExifDate, parseExifDate, parseInputDate, parseTime, planChange, readDates, shiftDate,
  uniqueName, writeDates, type Change,
} from './photo-date-changer';

const NEW = '2001:02:03 04:05:06';
const ALL: Change = { original: NEW, digitized: NEW, modified: NEW };
const noon = { h: 12, mi: 0, s: 0 };

const tiffOf = (b: Uint8Array) => {
  const s = jpegSegments(b).segments.find((x) => x.marker === 0xe1 && b[x.start + 4] === 0x45)!;
  return b.slice(s.start + 10, s.end);
};
/** Tutti i byte del file fuori dal blocco EXIF. */
const outsideExif = (b: Uint8Array) => {
  const s = jpegSegments(b).segments.find((x) => x.marker === 0xe1 && b[x.start + 4] === 0x45);
  return s ? [...b.subarray(0, s.start), ...b.subarray(s.end)] : [...b];
};
/** I tag diversi da date, fusi e puntatori: devono restare uguali. */
const others = (b: Uint8Array) =>
  parseTiff(tiffOf(b))
    .tags.filter((t) => ![0x0132, 0x8769, 0x8825, 0x9000, 0x9003, 0x9004, 0x9010, 0x9011, 0x9012].includes(t.tag) && t.ifd !== 'ifd1')
    .map((t) => [t.ifd, t.tag, t.type, t.count, t.value]);

/** JPEG con EXIF completo: le tre date più una MakerNote. */
function full(extra: Entry[] = []): Uint8Array {
  const spec = sampleEntries();
  spec.exif = [...spec.exif!, { tag: 0x9004, val: { t: 2 as const, v: '2026:03:15 10:22:02' } }, { tag: 0x927c, val: { t: 7 as const, v: Uint8Array.from([9, 8, 7, 6, 5, 4, 3, 2, 1]) } }, ...extra].sort((a, b) => a.tag - b.tag);
  return buildJpeg(spec);
}

describe('date', () => {
  it('legge e scrive il formato EXIF e rifiuta le date impossibili', () => {
    expect(formatExifDate(parseExifDate('2024:02:29 23:59:59')!)).toBe('2024:02:29 23:59:59');
    for (const bad of ['2023:02:29 10:00:00', '0000:00:00 00:00:00', '2024:13:01 10:00:00', '2024:01:01 24:00:00', '    :  :     :  :  ', '2024-01-01 10:00:00']) {
      expect(parseExifDate(bad)).toBeNull();
    }
    expect(parseInputDate('2024-03-15T10:22')).toMatchObject({ h: 10, s: 0 });
    expect(parseInputDate('')).toBeNull();
    expect(parseTime('23:59:59')).toEqual({ h: 23, mi: 59, s: 59 });
    expect(parseTime('24:00')).toBeNull();
    expect(OFFSETS).toContain('+01:00');
    expect(OFFSETS.every((o) => /^[+-]\d\d:\d\d$/.test(o))).toBe(true);
  });

  it('sposta attraverso mesi, anni e bisestili senza fusi del browser', () => {
    const at = (s: string, sec: number) => formatExifDate(shiftDate(parseExifDate(s)!, sec)!);
    expect(at('2024:02:28 23:00:00', 3600)).toBe('2024:02:29 00:00:00');
    expect(at('2024:01:01 00:00:00', -1)).toBe('2023:12:31 23:59:59');
    expect(at('2026:03:29 01:30:00', 3600)).toBe('2026:03:29 02:30:00');
    expect(shiftDate(parseExifDate('2999:12:31 23:59:59')!, 1)).toBeNull();
  });

  it('trova la data nel nome del file', () => {
    const f = (n: string) => {
      const r = dateFromName(n, noon);
      return r && [formatExifDate(r.date), r.hasTime];
    };
    expect(f('IMG_20240315_102201.jpg')).toEqual(['2024:03:15 10:22:01', true]);
    expect(f('PXL_20240315_102201123.jpg')).toEqual(['2024:03:15 10:22:01', true]);
    expect(f('WhatsApp Image 2024-03-15 at 10.22.01.jpeg')).toEqual(['2024:03:15 10:22:01', true]);
    expect(f('Screenshot_2024-03-15-10-22-01.jpg')).toEqual(['2024:03:15 10:22:01', true]);
    expect(f('IMG-20240315-WA0007.jpg')).toEqual(['2024:03:15 12:00:00', false]);
    expect(f('gita 1999.07.04.jpg')).toEqual(['1999:07:04 12:00:00', false]);
    expect(f('20241399_20240101_990000.jpg')).toEqual(['2024:01:01 12:00:00', false]);
    for (const n of ['DSC_0001.jpg', '1234567890123.jpg', 'IMG_20230229.jpg', 'foto.jpg']) expect(f(n)).toBeNull();
  });
});

describe('scrittura sul posto', () => {
  it('cambia solo i byte delle date: tutto il resto è identico', () => {
    const src = full();
    const out = writeDates(src, ALL);
    expect(out.length).toBe(src.length);
    const diff = [...out].flatMap((v, i) => (v === src[i] ? [] : [i]));
    expect(diff.length).toBeGreaterThan(0);
    // i byte diversi stanno tutti dentro le tre stringhe di 19 caratteri
    const text = String.fromCharCode(...out);
    const spans = [...text.matchAll(/2001:02:03 04:05:06/g)].map((m) => m.index);
    expect(spans).toHaveLength(3);
    expect(diff.every((i) => spans.some((s) => i >= s && i < s + 19))).toBe(true);
    expect(readDates(out)).toMatchObject({ original: NEW, digitized: NEW, modified: NEW });
    expect(others(out)).toEqual(others(src));
  });

  it('lo spostamento parte da ogni data esistente', () => {
    const src = full();
    const r = planChange(readDates(src), 'a.jpg', { mode: 'shift', seconds: 86400 + 3600 }, null);
    expect('change' in r && r.change).toEqual({ original: '2026:03:16 11:22:01', digitized: '2026:03:16 11:22:02', modified: '2026:03:16 11:22:01' });
  });
});

describe('voci e blocchi mancanti', () => {
  it('aggiunge date e fuso mancanti senza spostare i dati esistenti', () => {
    const src = buildJpeg();
    expect(readDates(src)).toMatchObject({ digitized: '', offset: '' });
    const out = writeDates(src, { ...ALL, offset: '+05:45' });
    expect(readDates(out)).toEqual({ hasExif: true, original: NEW, digitized: NEW, modified: NEW, offset: '+05:45', otherDates: false });
    expect(others(out)).toEqual(others(src));
    expect(outsideExif(out)).toEqual(outsideExif(src));
    expect(parseTiff(tiffOf(out)).thumbnail).toEqual(parseTiff(tiffOf(src)).thumbnail);
    // il blocco vecchio resta dov'era, salvo le date e il puntatore alla cartella Exif
    const a = tiffOf(src);
    const b = tiffOf(out);
    const changed = [...a].filter((v, i) => v !== b[i]).length;
    expect(changed).toBeLessThanOrEqual(19 * 2 + 4);
    const tags = parseTiff(b).tags.filter((t) => t.ifd === 'exif').map((t) => t.tag);
    expect(tags).toEqual([...tags].sort((x, y) => x - y));
    // seconda passata: ora tutto esiste e si scrive sul posto
    expect(writeDates(out, { ...ALL, offset: '-03:00' }).length).toBe(out.length);
  });

  it('crea la cartella Exif in un blocco big endian con il solo orientamento', () => {
    const tiff = minimalTiff(6);
    const len = 8 + tiff.length;
    const base = buildJpeg({ tiff: false });
    const src = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, 0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff, ...base.subarray(2)]);
    const out = writeDates(src, ALL);
    expect(readDates(out)).toMatchObject({ original: NEW, digitized: NEW, modified: NEW });
    expect(parseTiff(tiffOf(out)).tags.find((t) => t.tag === 0x0112)?.value).toBe(6);
    expect(outsideExif(out)).toEqual(outsideExif(src));
  });

  it('crea il blocco EXIF dopo JFIF in una foto che non ne ha', () => {
    const src = buildJpeg({ tiff: false, comment: 'ciao' });
    expect(readDates(src)).toMatchObject({ hasExif: false, original: '' });
    const out = writeDates(src, { ...ALL, offset: '+01:00' });
    expect(readDates(out)).toMatchObject({ hasExif: true, original: NEW, modified: NEW, offset: '+01:00' });
    expect(outsideExif(out)).toEqual([...src]);
    const s = jpegSegments(out).segments;
    expect(s[0].marker).toBe(0xe0);
    expect(s[1].marker).toBe(0xe1);
    expect(parseTiff(tiffOf(out)).tags.find((t) => t.tag === 0x9000)?.count).toBe(4);
  });

  it('aggiorna la dimensione della prima immagine nell’indice MPF', () => {
    const u32 = (n: number) => [(n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
    const mp = [0x4d, 0x4d, 0, 42, ...u32(8), 0, 1, 0xb0, 0x02, 0, 7, ...u32(32), ...u32(26), ...u32(0), ...u32(0), ...u32(1000), ...u32(0), ...u32(0), ...u32(0), ...u32(50), ...u32(900), ...u32(0)];
    const body = [0x4d, 0x50, 0x46, 0, ...mp];
    const base = buildJpeg({ tiff: false });
    const jfif = jpegSegments(base).segments[0].end;
    const src = Uint8Array.from([...base.subarray(0, jfif), 0xff, 0xe2, 0, body.length + 2, ...body, ...base.subarray(jfif)]);
    const out = writeDates(src, ALL);
    const delta = out.length - src.length;
    const read = (b: Uint8Array, rel: number) => {
      const s = jpegSegments(b).segments.find((x) => x.marker === 0xe2 && b[x.start + 4] === 0x4d)!;
      return new DataView(b.buffer).getUint32(s.start + 8 + rel);
    };
    expect(read(out, 30)).toBe(read(src, 30) + delta);
    // l'indice sta dopo l'EXIF nuovo: la seconda immagine non si sposta rispetto a lui
    expect(read(out, 50)).toBe(900);
  });
});

describe('errori e casi limite', () => {
  it('riconosce file non JPEG, troncati, danneggiati e troppo grandi', () => {
    const code = (fn: () => unknown) => {
      try {
        fn();
      } catch (e) {
        return (e as DateError).code;
      }
      return '';
    };
    expect(code(() => readDates(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])))).toBe('not-jpeg');
    expect(code(() => readDates(buildJpeg().slice(0, 40)))).toBe('bad-jpeg');
    const broken = buildJpeg();
    const at = jpegSegments(broken).segments[1].start + 10;
    broken.set([0xff, 0xff, 0xff, 0x0f], at + 4);
    expect(code(() => writeDates(broken, ALL))).toBe('bad-exif');
    const big = buildJpeg({ ifd0: [], exif: [{ tag: 0x927c, val: { t: 7, v: new Uint8Array(65400) } }] });
    expect(code(() => writeDates(big, ALL))).toBe('too-big');
  });

  it('non modifica il file passato', () => {
    const src = full();
    const copy = src.slice();
    writeDates(src, ALL);
    expect(src).toEqual(copy);
  });

  it('salta le foto senza la data richiesta', () => {
    const none = readDates(buildJpeg({ tiff: false }));
    expect(planChange(none, 'a.jpg', { mode: 'shift', seconds: 60 }, null)).toEqual({ skip: 'no-date' });
    expect(planChange(none, 'a.jpg', { mode: 'name', time: noon }, null)).toEqual({ skip: 'no-name-date' });
    expect(planChange({ ...none, original: '2999:12:31 23:59:59' }, 'a.jpg', { mode: 'shift', seconds: 60 }, null)).toEqual({ skip: 'range' });
    const set = planChange(none, 'a.jpg', { mode: 'set', date: parseInputDate('2001-02-03T04:05:06')! }, '+02:00');
    expect('change' in set && set.change).toEqual({ ...ALL, offset: '+02:00' });
  });

  it('segnala le date in XMP o IPTC', () => {
    expect(readDates(buildJpeg({ xmp: true })).otherDates).toBe(false);
    const xmp = new TextEncoder().encode('http://ns.adobe.com/xap/1.0/\0<x xmp:CreateDate="2020"/>');
    const base = buildJpeg({ tiff: false });
    const src = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0, xmp.length + 2, ...xmp, ...base.subarray(2)]);
    expect(readDates(src).otherDates).toBe(true);
  });

  it('rende unici i nomi nello ZIP', () => {
    const used = new Set<string>();
    expect(['a.jpg', 'A.jpg', 'a.jpg', 'b'].map((n) => uniqueName(n, used))).toEqual(['a.jpg', 'A (2).jpg', 'a (3).jpg', 'b']);
  });
});
