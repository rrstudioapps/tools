// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Da testo a diagramma di sequenza: lettura della sintassi e disegno in SVG. Logica pura.
import { escapeXml } from '../chart-maker/chart-maker';
import { wrap } from '../org-chart/org-chart';

export const LIMITS = { text: 20_000, participants: 30, events: 300, depth: 6, name: 60, label: 300 } as const;

export type Arrow = 'sync' | 'async' | 'reply';
export type Block = 'alt' | 'opt' | 'loop';

export interface Participant {
  id: string;
  label: string;
  actor: boolean;
}
export type Event =
  | { kind: 'message'; from: number; to: number; arrow: Arrow; text: string; activate: boolean; deactivate: boolean }
  | { kind: 'note'; side: 'left' | 'right' | 'over'; who: number[]; text: string }
  | { kind: 'activate' | 'deactivate'; who: number }
  | { kind: 'open'; block: Block; text: string }
  | { kind: 'else'; text: string }
  | { kind: 'end' };

export interface Diagram {
  title: string;
  participants: Participant[];
  events: Event[];
}

export type ErrorCode =
  | 'syntax' | 'name' | 'noLabel' | 'many' | 'events' | 'depth' | 'else' | 'end' | 'open' | 'inactive' | 'duplicate' | 'note' | 'long';

export class SequenceError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly line: number,
    readonly detail = '',
  ) {
    super(code);
  }
}

const ARROWS: Record<string, Arrow> = { '->': 'sync', '->>': 'async', '-->': 'reply' };

export function parse(source: string): Diagram {
  if (source.length > LIMITS.text) throw new SequenceError('long', 1);
  const participants: Participant[] = [];
  const events: Event[] = [];
  const active: number[] = [];
  const open: { block: Block; line: number }[] = [];
  let title = '';
  let line = 0;
  const fail = (code: ErrorCode, detail = ''): never => {
    throw new SequenceError(code, line, detail);
  };

  const who = (raw: string): number => {
    const id = raw.trim();
    if (!id || id.length > LIMITS.name || /[:,]|->|-->/.test(id)) fail('name', id);
    let i = participants.findIndex((p) => p.id === id);
    if (i < 0) {
      if (participants.length >= LIMITS.participants) fail('many');
      i = participants.push({ id, label: id, actor: false }) - 1;
      active.push(0);
    }
    return i;
  };
  const text = (raw: string): string => {
    const t = raw.trim().replace(/\\n/g, '\n');
    if (t.length > LIMITS.label) fail('long');
    return t;
  };
  const add = (e: Event): void => {
    if (events.length >= LIMITS.events) fail('events');
    events.push(e);
  };
  const deactivate = (i: number): void => {
    if (!active[i]) fail('inactive', participants[i].label);
    active[i]--;
  };

  const declared = new Set<string>();
  for (const raw of source.split(/\r\n|\r|\n/)) {
    line++;
    const s = raw.trim();
    if (!s || s.startsWith('#') || s.startsWith('//')) continue;
    // i messaggi si riconoscono per primi: un partecipante può chiamarsi «Loop» o «Note»
    const message = /^([^:]*?)\s*(-->|->>|->)\s*([+-]?)\s*([^:]*?)\s*(?::(.*))?$/.exec(s);
    const keyword = /^(\S+)(?:\s+(.*))?$/.exec(s)!;
    const word = keyword[1].toLowerCase().replace(/:$/, '');
    const rest = keyword[2] ?? '';
    if (message && !/^title\s+[^:]*?(->|-->)/i.test(s)) {
      const [, a, arrow, sign, b, label] = message;
      const from = who(a);
      const to = who(b);
      add({ kind: 'message', from, to, arrow: ARROWS[arrow], text: text(label ?? ''), activate: sign === '+', deactivate: sign === '-' });
      if (sign === '+') active[to]++;
      if (sign === '-') deactivate(from);
    } else if (word === 'title') title = text(s.slice(5).replace(/^\s*:/, ''));
    else if (word === 'participant' || word === 'actor') {
      const m = /^(.*?)(?:\s+as(?:\s+(.*))?)?$/i.exec(rest)!;
      const i = who(m[1]);
      const id = participants[i].id;
      if (declared.has(id)) fail('duplicate', id);
      declared.add(id);
      const label = /\sas(\s|$)/i.test(rest) ? text(m[2] ?? '') : id;
      if (!label) fail('noLabel');
      participants[i] = { id, label, actor: word === 'actor' };
    } else if (word === 'note') {
      const m = /^(left of|right of|over)\s+([^:]+):(.*)$/i.exec(rest) ?? fail('note');
      const side = m[1].toLowerCase().split(' ')[0] as 'left' | 'right' | 'over';
      const names = m[2].split(',');
      if (names.length > (side === 'over' ? 2 : 1)) fail('note');
      const list = names.map(who);
      const value = text(m[3]);
      if (!value) fail('noLabel');
      add({ kind: 'note', side, who: list, text: value });
    } else if (word === 'alt' || word === 'opt' || word === 'loop') {
      if (open.length >= LIMITS.depth) fail('depth');
      open.push({ block: word, line });
      add({ kind: 'open', block: word, text: text(rest) });
    } else if (word === 'else') {
      if (open[open.length - 1]?.block !== 'alt') fail('else');
      add({ kind: 'else', text: text(rest) });
    } else if (word === 'end' && !rest) {
      if (!open.pop()) fail('end');
      add({ kind: 'end' });
    } else if (word === 'activate' || word === 'deactivate') {
      const i = who(rest);
      if (word === 'activate') active[i]++;
      else deactivate(i);
      add({ kind: word, who: i });
    } else fail('syntax', s.slice(0, 60));
  }
  const unclosed = open[open.length - 1];
  if (unclosed) throw new SequenceError('open', unclosed.line, unclosed.block);
  return { title, participants, events };
}

// ---------------------------------------------------------------- disegno

const CHAR = 7.3;
const LINE = 16;
const BAR = 10;
const OFFSET = 4;
const SELF = 36;

const lines = (s: string, width: number): string[] => (s ? s.split('\n').flatMap((part) => wrap(part, width, 99)) : []);
const widthOf = (list: string[]): number => Math.ceil(Math.max(0, ...list.map((l) => [...l].length)) * CHAR);

export interface Drawing {
  svg: string;
  width: number;
  height: number;
}

export function draw(d: Diagram): Drawing {
  const n = d.participants.length;
  const heads = d.participants.map((p) => lines(p.label, 18));
  const headWidth = heads.map((h) => Math.max(90, widthOf(h) + 20));
  const headHeight = Math.max(0, ...d.participants.map((p, i) => heads[i].length * LINE + (p.actor ? 46 : 16)));

  // distanze minime fra le linee di vita: intestazioni, testi dei messaggi e note
  const needs: [number, number, number][] = [];
  const need = (a: number, b: number, width: number): void => {
    if (a >= 0 && b < n && a < b) needs.push([a, b, width]);
  };
  for (let i = 1; i < n; i++) need(i - 1, i, (headWidth[i - 1] + headWidth[i]) / 2 + 20);
  for (const e of d.events) {
    if (e.kind === 'message') {
      const w = widthOf(lines(e.text, 40));
      if (e.from === e.to) need(e.from, e.from + 1, w + SELF + 30);
      else need(Math.min(e.from, e.to), Math.max(e.from, e.to), w + 30);
    } else if (e.kind === 'note') {
      const w = widthOf(lines(e.text, 30)) + 16;
      const [a, b] = [Math.min(...e.who), Math.max(...e.who)];
      if (e.side === 'left') need(a - 1, a, w + 30);
      else if (e.side === 'right') need(a, a + 1, w + 30);
      else if (a !== b) need(a, b, w - 30);
      else {
        need(a - 1, a, w / 2 + 20);
        need(a, a + 1, w / 2 + 20);
      }
    }
  }
  const x: number[] = [];
  for (let j = 0; j < n; j++) x[j] = Math.max(j ? x[j - 1] : 0, ...needs.filter((c) => c[1] === j).map(([a, , w]) => x[a] + w));

  const frames: string[] = [];
  const bars: { x: number; y1: number; y2: number; depth: number }[] = [];
  const marks: string[] = [];
  let min = 0;
  let max = n ? x[n - 1] : 0;
  const stack: { y: number; block: Block; text: string; min: number; max: number; splits: { y: number; text: string }[] }[] = [];
  const active = d.participants.map(() => [] as number[]);
  /** Allarga il disegno e il riquadro aperto perché contengano l'intervallo dato. */
  const cover = (a: number, b: number): void => {
    min = Math.min(min, a);
    max = Math.max(max, b);
    const top = stack[stack.length - 1];
    if (top) {
      top.min = Math.min(top.min, a);
      top.max = Math.max(top.max, b);
    }
  };
  x.forEach((cx, i) => cover(cx - headWidth[i] / 2, cx + headWidth[i] / 2));
  const text = (tx: number, y: number, list: string[], anchor: string, attrs = ''): string =>
    list.map((l, i) => `<text x="${tx}" y="${y + i * LINE}" text-anchor="${anchor}"${attrs}>${escapeXml(l)}</text>`).join('');
  /** Bordo della linea di vita (o dell'attivazione più esterna) verso il lato dato. */
  const edge = (i: number, side: number): number => {
    const depth = active[i].length;
    if (!depth) return x[i];
    return x[i] + (depth - 1) * OFFSET + (side * BAR) / 2;
  };
  const start = (i: number, y: number): void => {
    active[i].push(y);
    cover(x[i] - BAR / 2, x[i] + (active[i].length - 1) * OFFSET + BAR / 2);
  };
  const stop = (i: number, y: number): void => {
    const from = active[i].pop();
    if (from !== undefined) bars.push({ x: x[i], y1: from, y2: Math.max(y, from + 8), depth: active[i].length });
  };
  const head = (y: number, x2: number, dir: number, arrow: Arrow): string =>
    arrow === 'sync'
      ? `<path d="M${x2} ${y}l${-dir * 10} -5v10z" fill="#222222"/>`
      : `<path d="M${x2 - dir * 10} ${y - 5}L${x2} ${y}l${-dir * 10} 5" fill="none" stroke="#222222" stroke-width="1.4"/>`;

  const titleLines = lines(d.title, 60);
  const top = 16 + (titleLines.length ? titleLines.length * LINE + 10 : 0);
  let y = top + headHeight + 16;

  for (const e of d.events) {
    if (e.kind === 'message') {
      const label = lines(e.text, 40);
      const dash = e.arrow === 'reply' ? ' stroke-dasharray="6 4"' : '';
      y += label.length * LINE + 6;
      if (e.from === e.to) {
        const i = e.from;
        const x1 = edge(i, 1);
        const y1 = y - label.length * LINE;
        if (e.activate) start(i, y + 14);
        const x2 = edge(i, 1);
        const right = Math.max(x1, x2) + SELF;
        marks.push(`<path d="M${x1} ${y1}H${right}V${y + 14}H${x2 + 1}" fill="none" stroke="#222222" stroke-width="1.4"${dash}/>`, head(y + 14, x2, -1, e.arrow));
        marks.push(text(right + 6, y1 + 10, label, 'start'));
        cover(x1, right + 6 + widthOf(label));
        y += 14;
        if (e.deactivate) stop(i, y1);
      } else {
        const dir = x[e.to] > x[e.from] ? 1 : -1;
        const x1 = edge(e.from, dir);
        if (e.activate) start(e.to, y);
        const x2 = edge(e.to, -dir);
        marks.push(`<path d="M${x1} ${y}H${x2}" stroke="#222222" stroke-width="1.4"${dash}/>`, head(y, x2, dir, e.arrow));
        const middle = (x[e.from] + x[e.to]) / 2;
        marks.push(text(middle, y - 6 - (label.length - 1) * LINE, label, 'middle'));
        cover(Math.min(x1, x2, middle - widthOf(label) / 2), Math.max(x1, x2, middle + widthOf(label) / 2));
        if (e.deactivate) stop(e.from, y);
      }
      y += 12;
    } else if (e.kind === 'note') {
      const label = lines(e.text, 30);
      let w = widthOf(label) + 16;
      let left: number;
      const a = Math.min(...e.who.map((i) => x[i]));
      const b = Math.max(...e.who.map((i) => x[i]));
      if (e.side === 'left') left = a - w - 12;
      else if (e.side === 'right') left = a + 12;
      else {
        if (a !== b) w = Math.max(w, b - a + 40);
        left = (a + b) / 2 - w / 2;
      }
      const h = label.length * LINE + 10;
      marks.push(`<rect x="${left}" y="${y}" width="${w}" height="${h}" rx="3" fill="#fff4bf" stroke="#8a6d00"/>`, text(left + w / 2, y + 17, label, 'middle'));
      cover(left, left + w);
      y += h + 12;
    } else if (e.kind === 'activate') start(e.who, y - 4);
    else if (e.kind === 'deactivate') stop(e.who, y - 6);
    else if (e.kind === 'open') {
      stack.push({ y, block: e.block, text: e.text, min: Infinity, max: -Infinity, splits: [] });
      y += 30;
    } else if (e.kind === 'else') {
      stack[stack.length - 1]?.splits.push({ y, text: e.text });
      y += 26;
    } else {
      const f = stack.pop()!;
      if (f.min > f.max) f.min = f.max = x[0] ?? 0;
      const labels = [`${f.block}${f.text ? ` [${f.text}]` : ''}`, ...f.splits.map((s) => `else${s.text ? ` [${s.text}]` : ''}`)].map((s) => s.replace(/\n/g, ' '));
      const left = f.min - 10;
      const right = Math.max(f.max + 10, left + widthOf(labels) + 16);
      frames.push(
        `<rect x="${left}" y="${f.y}" width="${right - left}" height="${y - f.y}" fill="none" stroke="#555555"/>` +
          text(left + 6, f.y + 15, [labels[0]], 'start', ' font-weight="bold"') +
          f.splits
            .map((s, i) => `<path d="M${left} ${s.y}H${right}" stroke="#555555" stroke-dasharray="5 4"/>` + text(left + 6, s.y + 15, [labels[i + 1]], 'start', ' font-weight="bold"'))
            .join(''),
      );
      cover(left, right);
      y += 12;
    }
  }
  y += 8;
  active.forEach((list, i) => {
    while (list.length) stop(i, y);
  });
  const bottom = y;
  const height = Math.ceil(bottom + (n ? headHeight : 0) + 16);

  const box = (i: number, at: number): string => {
    const cx = x[i];
    if (d.participants[i].actor) {
      return (
        `<g stroke="#222222" stroke-width="1.5" fill="none"><circle cx="${cx}" cy="${at + 8}" r="6"/><path d="M${cx} ${at + 14}v13M${cx - 10} ${at + 19}h20M${cx - 8} ${at + 38}l8 -11l8 11"/></g>` +
        text(cx, at + 52, heads[i], 'middle')
      );
    }
    const h = heads[i].length * LINE + 12;
    return (
      `<rect x="${cx - headWidth[i] / 2}" y="${at}" width="${headWidth[i]}" height="${h}" rx="4" fill="#eef2f7" stroke="#222222"/>` + text(cx, at + 18, heads[i], 'middle')
    );
  };
  const boxHeight = (i: number): number => heads[i].length * LINE + (d.participants[i].actor ? 46 : 12);
  const lifelines = x.map((cx, i) => `<path d="M${cx} ${top + headHeight}V${bottom}" stroke="#888888" stroke-dasharray="3 4"/>` + box(i, top + headHeight - boxHeight(i)) + box(i, bottom)).join('');
  // le attivazioni annidate si disegnano sopra quelle che le contengono
  const activations = bars
    .sort((a, b) => a.depth - b.depth)
    .map((b) => `<rect x="${b.x - BAR / 2 + b.depth * OFFSET}" y="${b.y1}" width="${BAR}" height="${b.y2 - b.y1}" fill="#d5dde8" stroke="#222222"/>`)
    .join('');

  const center = (min + max) / 2;
  const titleWidth = widthOf(titleLines);
  min = Math.min(min, center - titleWidth / 2);
  max = Math.max(max, center + titleWidth / 2);
  const left = Math.floor(min - 16);
  const width = Math.ceil(max + 16) - left;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} 0 ${width} ${height}" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="12" fill="#111111">` +
    `<rect x="${left}" y="0" width="${width}" height="${height}" fill="#ffffff"/>` +
    text(center, 28, titleLines, 'middle', ' font-weight="bold"') +
    lifelines +
    activations +
    frames.join('') +
    marks.join('') +
    '</svg>';
  return { svg, width, height };
}
