// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/** Sottotitoli SRT, WebVTT e SBV: lettura, scrittura, tempi, pulizia e controlli. Logica pura, senza Angular. */

export const FORMATS = ['srt', 'vtt', 'sbv'] as const;
export type Format = (typeof FORMATS)[number];

export const MAX_CHARS = 3 * 1024 * 1024;
export const MAX_CUES = 20_000;

export interface Cue {
  /** Millisecondi. */
  start: number;
  end: number;
  text: string;
  /** Identificatore e impostazioni di posizione (solo WebVTT). */
  id?: string;
  settings?: string;
}

export interface Subtitles {
  format: Format;
  cues: Cue[];
  /** Blocchi STYLE e REGION di un WebVTT, riscritti solo in uscita WebVTT. */
  header: string[];
  /** Numeri di riga (da 1) che non è stato possibile leggere. */
  skipped: number[];
  truncated: boolean;
}

// ---------------------------------------------------------------------------
// Tempi
// ---------------------------------------------------------------------------

/** Legge «1:02:03,500», «02:03.5», «75» (secondi). Null se non è un tempo. */
export function parseTime(raw: string): number | null {
  const m = /^(?:(?:(\d{1,3}):)?(\d{1,2}):)?(\d{1,6})(?:[.,](\d{1,3}))?$/.exec(raw.trim());
  if (!m) return null;
  const [, h, min, sec, frac] = m;
  if (min !== undefined && Number(sec) > 59) return null;
  if (h !== undefined && Number(min) > 59) return null;
  return Number(h ?? 0) * 3_600_000 + Number(min ?? 0) * 60_000 + Number(sec) * 1000 + Number((frac ?? '').padEnd(3, '0'));
}

export function formatTime(ms: number, format: Format): string {
  const t = Math.max(0, Math.round(ms));
  const p = (n: number, w = 2): string => String(n).padStart(w, '0');
  const h = Math.floor(t / 3_600_000);
  const rest = `${p(Math.floor(t / 60_000) % 60)}:${p(Math.floor(t / 1000) % 60)}${format === 'srt' ? ',' : '.'}${p(t % 1000, 3)}`;
  return `${format === 'sbv' ? h : p(h)}:${rest}`;
}

// ---------------------------------------------------------------------------
// Lettura
// ---------------------------------------------------------------------------

const STAMP = '(?:\\d{1,3}:)?\\d{1,2}:\\d{2}[.,]\\d{1,3}';
const ARROW_RE = new RegExp(`^\\s*(${STAMP})\\s*-->\\s*(${STAMP})(\\s.*)?$`);
const SBV_RE = new RegExp(`^\\s*(${STAMP}),(${STAMP})\\s*$`);

export function detectFormat(text: string): Format {
  const t = text.replace(/^﻿/, '');
  if (/^WEBVTT(?:[ \t\r\n]|$)/.test(t)) return 'vtt';
  if (t.includes('-->')) return 'srt';
  return t.split(/\r\n|\r|\n/).some((l) => SBV_RE.test(l)) ? 'sbv' : 'srt';
}

export function parseSubtitles(input: string): Subtitles {
  const text = input.replace(/^﻿/, '');
  const format = detectFormat(text);
  const lines = text.split(/\r\n|\r|\n/);
  const timing = format === 'sbv' ? SBV_RE : ARROW_RE;
  const out: Subtitles = { format, cues: [], header: [], skipped: [], truncated: false };
  let i = 0;
  // l'intestazione WEBVTT arriva fino alla prima riga vuota
  if (format === 'vtt') while (i < lines.length && lines[i].trim() !== '' && !lines[i].includes('-->')) i++;
  /** Righe in attesa: possono essere il numero o l'identificatore della battuta che segue. */
  let pending: { line: string; n: number }[] = [];
  const flush = (): void => {
    for (const p of pending) out.skipped.push(p.n);
    pending = [];
  };
  while (i < lines.length) {
    const line = lines[i];
    const m = timing.exec(line);
    if (!m) {
      if (line.trim() === '') flush();
      else if (format === 'vtt' && pending.length === 0 && /^(NOTE|STYLE|REGION)(?:\s|$)/.test(line)) {
        const block: string[] = [];
        while (i < lines.length && lines[i].trim() !== '' && !lines[i].includes('-->')) block.push(lines[i++]);
        if (!line.startsWith('NOTE')) out.header.push(block.join('\n'));
        continue;
      } else pending.push({ line, n: i + 1 });
      i++;
      continue;
    }
    const before = pending.pop();
    flush();
    const body: string[] = [];
    const timingLine = ++i;
    while (i < lines.length && lines[i].trim() !== '' && !timing.test(lines[i])) body.push(lines[i++]);
    // senza riga vuota tra due battute, il numero della successiva finisce nel testo
    if (i < lines.length && timing.test(lines[i]) && /^\s*\d+\s*$/.test(body[body.length - 1] ?? '')) body.pop();
    const start = parseTime(m[1]);
    const end = parseTime(m[2]);
    if (start === null || end === null) {
      out.skipped.push(timingLine);
      continue;
    }
    if (out.cues.length >= MAX_CUES) {
      out.truncated = true;
      break;
    }
    const cue: Cue = { start, end, text: body.map((l) => l.trimEnd()).join('\n') };
    if (format === 'vtt') {
      if (before) cue.id = before.line.trim();
      if (m[3]?.trim()) cue.settings = m[3].trim();
    } else if (before && !/^\s*\d+\s*$/.test(before.line)) {
      out.skipped.push(before.n);
    }
    out.cues.push(cue);
  }
  flush();
  return out;
}

/** UTF-8, UTF-16 (con BOM) o, se non è UTF-8 valido, Windows-1252 (frequente nei vecchi .srt). */
export function decodeBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// ---------------------------------------------------------------------------
// Scrittura e conversione del testo
// ---------------------------------------------------------------------------

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', nbsp: ' ', lrm: '‎', rlm: '‏' };

/** Adatta il testo di una battuta al formato di arrivo. */
export function convertText(text: string, from: Format, to: Format): string {
  if (from === to) return text;
  if (from === 'vtt') {
    // restano solo <i>, <b>, <u> (senza classi); voci, classi, ruby e tempi interni sono solo di WebVTT
    return text
      .replace(/<\/?([ibu])(?:\.[^<>]*)?>/g, (tag, name: string) => (tag.startsWith('</') ? `</${name}>` : `<${name}>`))
      .replace(/<(?!\/?[ibu]>)[^<>]*>/g, '')
      .replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, e: string) => ENTITIES[e]);
  }
  if (to === 'vtt') {
    return text
      .replace(/\{\\[^{}]*\}/g, '')
      .replace(/<\/?font\b[^<>]*>/gi, '')
      .replace(/&(?!(?:amp|lt|gt|nbsp|lrm|rlm);)/g, '&amp;')
      .replace(/<(?!\/?[ibu]>)/gi, '&lt;')
      .replace(/-->/g, '--&gt;');
  }
  return text;
}

export function serialize(cues: readonly Cue[], format: Format, source: Format = format, header: readonly string[] = []): string {
  const blocks = cues.map((c, i) => {
    const body = convertText(c.text, source, format)
      .split('\n')
      .filter((l) => l.trim() !== '')
      .join('\n');
    const start = formatTime(c.start, format);
    const end = formatTime(c.end, format);
    let time = `${start} --> ${end}`;
    let id = '';
    if (format === 'sbv') time = `${start},${end}`;
    if (format === 'srt') id = `${i + 1}\n`;
    if (format === 'vtt') {
      if (c.id && !/^\d+$/.test(c.id)) id = `${c.id}\n`;
      if (c.settings) time += ` ${c.settings}`;
    }
    return `${id}${time}${body ? '\n' + body : ''}`;
  });
  if (format === 'vtt') blocks.unshift('WEBVTT', ...(source === 'vtt' ? header : []));
  return blocks.length ? blocks.join('\n\n') + '\n' : '';
}

// ---------------------------------------------------------------------------
// Tempi: spostamento e riscalatura
// ---------------------------------------------------------------------------

/** t' = t × factor + offset. Le battute che finirebbero prima dello zero vengono tolte. */
export function retime(cues: readonly Cue[], factor: number, offset: number): Cue[] {
  const out: Cue[] = [];
  for (const c of cues) {
    const end = Math.round(c.end * factor + offset);
    if (end <= 0) continue;
    out.push({ ...c, start: Math.max(0, Math.round(c.start * factor + offset)), end });
  }
  return out;
}

export const FRAME_RATES = ['23.976', '24', '25', '29.97', '30', '50', '59.94', '60'] as const;
export type FrameRate = (typeof FRAME_RATES)[number];

const exactFps = (f: FrameRate): number => ({ '23.976': 24000 / 1001, '29.97': 30000 / 1001, '59.94': 60000 / 1001 } as Partial<Record<FrameRate, number>>)[f] ?? Number(f);

/** Sottotitoli sincronizzati a `from` fps, video a `to` fps: gli stessi fotogrammi cadono a t × from / to. */
export function fpsFactor(from: FrameRate, to: FrameRate): number {
  return exactFps(from) / exactFps(to);
}

/** Retta che porta `old1` in `new1` e `old2` in `new2`; null se i punti coincidono o l'ordine si invertirebbe. */
export function twoPoints(old1: number, new1: number, old2: number, new2: number): { factor: number; offset: number } | null {
  if (old1 === old2) return null;
  const factor = (new2 - new1) / (old2 - old1);
  if (!Number.isFinite(factor) || factor < 0.5 || factor > 2) return null;
  return { factor, offset: new1 - old1 * factor };
}

// ---------------------------------------------------------------------------
// Unione e divisione
// ---------------------------------------------------------------------------

/** Accoda il secondo file, spostato di `offset` ms, e riordina per inizio. */
export function mergeCues(a: readonly Cue[], b: readonly Cue[], offset: number): Cue[] {
  return sortCues([...a, ...retime(b, 1, offset)]);
}

export function lastEnd(cues: readonly Cue[]): number {
  return cues.reduce((max, c) => Math.max(max, c.end), 0);
}

/** Le battute che iniziano prima di `at` vanno nella prima parte. `rebase` fa ripartire la seconda da zero. */
export function splitCues(cues: readonly Cue[], at: number, rebase: boolean): [Cue[], Cue[]] {
  const first = cues.filter((c) => c.start < at);
  const second = cues.filter((c) => c.start >= at);
  return [first, rebase ? retime(second, 1, -at) : second];
}

export function sortCues(cues: readonly Cue[]): Cue[] {
  return [...cues].sort((a, b) => a.start - b.start || a.end - b.end);
}

// ---------------------------------------------------------------------------
// Pulizia
// ---------------------------------------------------------------------------

export function stripTags(text: string): string {
  return text.replace(/\{\\[^{}]*\}/g, '').replace(/<\/?[A-Za-z0-9][^<>]*>/g, '');
}

/** Toglie le didascalie per non udenti: [rumori], (rumori), note musicali e nomi in maiuscolo seguiti da «:». */
export function stripSdh(text: string): string {
  const cleaned = text
    .replace(/\[[^[\]]*\]/g, '')
    .replace(/\([^()]*\)/g, '')
    .replace(/♪[^♪]*♪/g, '')
    .split('\n')
    .map((l) =>
      l
        .trim()
        .replace(/^(\s*(?:<[^<>]*>)*\s*(?:[-–]\s*)?)\p{Lu}[\p{Lu}\p{N} .'’]{1,30}:(?=\s|$)/u, '$1')
        .replace(/[♪♫]/g, '')
        .replace(/ {2,}/g, ' ')
        .trim(),
    )
    // righe rimaste con soli tratti, punteggiatura o tag
    .filter((l) => /[\p{L}\p{N}?!…]/u.test(l.replace(/<[^<>]*>|\{\\[^{}]*\}/g, '')));
  return cleaned.join('\n');
}

/** Applica la pulizia scelta; le battute rimaste senza testo vengono tolte. */
export function clean(cues: readonly Cue[], options: { tags: boolean; sdh: boolean }): Cue[] {
  if (!options.tags && !options.sdh) return [...cues];
  const out: Cue[] = [];
  for (const c of cues) {
    let text = c.text;
    if (options.sdh) text = stripSdh(text);
    if (options.tags) text = stripTags(text);
    if (text.trim() !== '') out.push({ ...c, text });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Controlli
// ---------------------------------------------------------------------------

export type Issue = 'duration' | 'overlap' | 'order' | 'cps' | 'line' | 'lines' | 'empty';

export interface Limits {
  maxCps: number;
  maxLine: number;
  maxLines: number;
}

export const DEFAULT_LIMITS: Limits = { maxCps: 17, maxLine: 42, maxLines: 2 };

/** Righe come si leggono: senza tag, con le entità WebVTT contate come un carattere. */
function visibleLines(text: string): string[] {
  return stripTags(text)
    .replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, e: string) => ENTITIES[e])
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');
}

/** Caratteri al secondo, spazi compresi e a capo esclusi; 0 se la durata non è positiva. */
export function cps(cue: Cue): number {
  const chars = visibleLines(cue.text).reduce((n, l) => n + [...l].length, 0);
  return cue.end > cue.start ? (chars * 1000) / (cue.end - cue.start) : 0;
}

export function checkCues(cues: readonly Cue[], limits: Limits = DEFAULT_LIMITS): Issue[][] {
  let prevStart = 0;
  return cues.map((c, i) => {
    const found: Issue[] = [];
    const lines = visibleLines(c.text);
    if (lines.length === 0) found.push('empty');
    if (c.end <= c.start) found.push('duration');
    if (c.start < prevStart) found.push('order');
    prevStart = c.start;
    const next = cues[i + 1];
    if (next && next.start >= c.start && next.start < c.end) found.push('overlap');
    if (cps(c) > limits.maxCps) found.push('cps');
    if (lines.some((l) => [...l].length > limits.maxLine)) found.push('line');
    if (lines.length > limits.maxLines) found.push('lines');
    return found;
  });
}

/** Ordina e accorcia le battute che invadono la successiva (se hanno lo stesso inizio restano come sono). */
export function fixOverlaps(cues: readonly Cue[]): Cue[] {
  const sorted = sortCues(cues);
  return sorted.map((c, i) => {
    const next = sorted[i + 1];
    return next && next.start < c.end && next.start > c.start ? { ...c, end: next.start } : c;
  });
}
