// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import {
  MAX_CUES, checkCues, clean, convertText, cps, decodeBytes, detectFormat, fixOverlaps, formatTime, fpsFactor, lastEnd, mergeCues,
  parseSubtitles, parseTime, retime, serialize, splitCues, stripSdh, stripTags, twoPoints, type Cue,
} from './subtitle-editor';

const SRT = '1\r\n00:00:01,000 --> 00:00:03,500\r\nCiao a tutti.\r\n\r\n2\r\n00:00:04,000 --> 00:00:06,000\r\n<i>Seconda</i> riga\r\ne terza\r\n';
const c = (start: number, end: number, text = 'x'): Cue => ({ start, end, text });

describe('tempi', () => {
  it('legge e scrive', () => {
    expect(parseTime('1:02:03,500')).toBe(3_723_500);
    expect(parseTime('02:03.5')).toBe(123_500);
    expect(parseTime('75')).toBe(75_000);
    expect(parseTime('00:61:00')).toBeNull();
    expect(parseTime('00:99')).toBeNull();
    expect(parseTime('')).toBeNull();
    expect(parseTime('-5')).toBeNull();
    expect(formatTime(3_723_500, 'srt')).toBe('01:02:03,500');
    expect(formatTime(3_723_500, 'vtt')).toBe('01:02:03.500');
    expect(formatTime(3_723_500, 'sbv')).toBe('1:02:03.500');
    expect(formatTime(-4, 'srt')).toBe('00:00:00,000');
  });
});

describe('lettura e scrittura', () => {
  it('SRT con CRLF e BOM', () => {
    const s = parseSubtitles('﻿' + SRT);
    expect(s.format).toBe('srt');
    expect(s.skipped).toEqual([]);
    expect(s.cues).toEqual([c(1000, 3500, 'Ciao a tutti.'), c(4000, 6000, '<i>Seconda</i> riga\ne terza')]);
    expect(serialize(s.cues, 'srt')).toBe(SRT.replace(/\r/g, ''));
  });
  it('SRT senza righe vuote tra le battute', () => {
    const s = parseSubtitles('1\n00:00:01,000 --> 00:00:02,000\nUno\n2\n00:00:03,000 --> 00:00:04,000\nDue');
    expect(s.cues.map((x) => x.text)).toEqual(['Uno', 'Due']);
  });
  it('WebVTT: identificatori, impostazioni, NOTE e STYLE (esempio della specifica W3C)', () => {
    const vtt = 'WEBVTT - Titolo\n\nSTYLE\n::cue { color: lime }\n\nNOTE commento\n\nintro\n00:11.000 --> 00:13.000 line:0 align:start\n<v Roger Bingham>We are in New York City\n';
    const s = parseSubtitles(vtt);
    expect(s.format).toBe('vtt');
    expect(s.cues).toEqual([{ start: 11_000, end: 13_000, text: '<v Roger Bingham>We are in New York City', id: 'intro', settings: 'line:0 align:start' }]);
    expect(s.header).toEqual(['STYLE\n::cue { color: lime }']);
    expect(s.skipped).toEqual([]);
    const back = serialize(s.cues, 'vtt', 'vtt', s.header);
    expect(back).toBe('WEBVTT\n\nSTYLE\n::cue { color: lime }\n\nintro\n00:00:11.000 --> 00:00:13.000 line:0 align:start\n<v Roger Bingham>We are in New York City\n');
    expect(serialize(s.cues, 'srt', 'vtt', s.header)).toBe('1\n00:00:11,000 --> 00:00:13,000\nWe are in New York City\n');
  });
  it('SBV', () => {
    const s = parseSubtitles('0:00:01.000,0:00:02.500\nHello\n\n0:00:03.000,0:00:04.000\nBye\n');
    expect(s.format).toBe('sbv');
    expect(s.cues).toEqual([c(1000, 2500, 'Hello'), c(3000, 4000, 'Bye')]);
    expect(serialize(s.cues, 'sbv')).toBe('0:00:01.000,0:00:02.500\nHello\n\n0:00:03.000,0:00:04.000\nBye\n');
  });
  it('righe illeggibili e input vuoto', () => {
    expect(parseSubtitles('ciao\n\n00:00:01,000 --> 00:00:02,000\nok').skipped).toEqual([1]);
    expect(parseSubtitles('').cues).toEqual([]);
    expect(serialize([], 'srt')).toBe('');
    expect(detectFormat('testo qualunque')).toBe('srt');
  });
  it('intestazione WebVTT senza riga vuota e impostazioni con spazi', () => {
    const s = parseSubtitles('WEBVTT\n00:01.000 --> 00:02.000   align:start  \nciao');
    expect(s.cues).toEqual([{ start: 1000, end: 2000, text: 'ciao', settings: 'align:start' }]);
  });
  it('limite di battute', () => {
    const s = parseSubtitles('00:00:01,000 --> 00:00:02,000\na\n\n'.repeat(MAX_CUES + 1));
    expect(s.cues.length).toBe(MAX_CUES);
    expect(s.truncated).toBe(true);
  });
  it('converte tag ed entità', () => {
    expect(convertText('<c.yellow>A &amp; B</c> <i.loud>no</i>', 'vtt', 'srt')).toBe('A & B <i>no</i>');
    expect(convertText('{\\an8}<font color="red">1 < 2 & <b>x</b></font>', 'srt', 'vtt')).toBe('1 &lt; 2 &amp; <b>x</b>');
    expect(convertText('<v A>ciao', 'vtt', 'vtt')).toBe('<v A>ciao');
  });
  it('decodifica UTF-8, Windows-1252 e UTF-16', () => {
    expect(decodeBytes(new Uint8Array([0xc3, 0xa8]))).toBe('è');
    expect(decodeBytes(new Uint8Array([0x70, 0x65, 0x72, 0xf2]))).toBe('però');
    expect(decodeBytes(new Uint8Array([0xff, 0xfe, 0x61, 0x00]))).toBe('a');
  });
});

describe('tempi di un file', () => {
  it('sposta, toglie ciò che finisce prima di zero', () => {
    expect(retime([c(1000, 2000), c(5000, 6000)], 1, -2000)).toEqual([c(3000, 4000)]);
    expect(retime([c(1000, 3000)], 1, -2000)).toEqual([c(0, 1000)]);
    expect(retime([c(1000, 2000)], 1, 500)).toEqual([c(1500, 2500)]);
  });
  it('fps: 25 → 23,976 allunga del 4,27%', () => {
    expect(fpsFactor('25', '23.976')).toBeCloseTo(1.0427, 4);
    expect(retime([c(3_600_000, 3_601_000)], fpsFactor('25', '23.976'), 0)[0].start).toBe(3_753_750);
  });
  it('due punti di riferimento', () => {
    const t = twoPoints(1000, 2000, 11_000, 13_000)!;
    expect(t.factor).toBeCloseTo(1.1);
    expect(retime([c(1000, 11_000)], t.factor, t.offset)).toEqual([c(2000, 13_000)]);
    expect(twoPoints(1000, 2000, 1000, 3000)).toBeNull();
    expect(twoPoints(1000, 5000, 2000, 4000)).toBeNull();
  });
  it('unisce e divide', () => {
    const merged = mergeCues([c(1000, 2000, 'a')], [c(500, 900, 'b')], 2000);
    expect(merged.map((x) => [x.start, x.text])).toEqual([[1000, 'a'], [2500, 'b']]);
    expect(lastEnd(merged)).toBe(2900);
    const [first, second] = splitCues(merged, 2500, true);
    expect(first.length).toBe(1);
    expect(second).toEqual([c(0, 400, 'b')]);
    expect(splitCues(merged, 2500, false)[1][0].start).toBe(2500);
  });
});

describe('pulizia e controlli', () => {
  it('toglie tag e didascalie', () => {
    expect(stripTags('{\\an8}<i>ciao</i> 1 < 2')).toBe('ciao 1 < 2');
    expect(stripSdh('[porta che sbatte]\n- MARIO: Chi è?\n(sospira)')).toBe('- Chi è?');
    expect(stripSdh('♪ la la la ♪')).toBe('');
    expect(stripSdh('Alle 10:30 in punto')).toBe('Alle 10:30 in punto');
    expect(clean([c(0, 1, '[musica]'), c(1, 2, '<b>sì</b>')], { tags: true, sdh: true })).toEqual([c(1, 2, 'sì')]);
  });
  it('segnala sovrapposizioni, velocità, righe lunghe, durata e ordine', () => {
    const list = [c(0, 2000, 'ok'), c(1500, 1600, 'x'.repeat(50)), c(1000, 1000, ''), c(3000, 4000, 'a\nb\nc')];
    const issues = checkCues(list);
    expect(issues[0]).toEqual(['overlap']);
    expect(issues[1]).toEqual(['cps', 'line']);
    expect(issues[2]).toEqual(['empty', 'duration', 'order']);
    expect(issues[3]).toEqual(['lines']);
    expect(cps(c(0, 2000, '<i>1234567890</i>\n1234567890'))).toBe(10);
  });
  it('corregge le sovrapposizioni', () => {
    expect(fixOverlaps([c(1000, 3000), c(0, 1500)])).toEqual([c(0, 1000), c(1000, 3000)]);
    expect(fixOverlaps([c(0, 2000), c(0, 1000)])).toEqual([c(0, 1000), c(0, 2000)]);
  });
});
