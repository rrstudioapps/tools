// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Logica dell'orario settimanale: fasce, materie, scena grafica per SVG/PNG/PDF e calendario ICS ripetuto. */
import { escapeText, hashHex, joinLines } from '../ics-vcard-generator/ics-vcard-generator';

export const MAX_SLOTS = 16;
export const MAX_SUBJECTS = 30;
export const MAX_TEXT = 40;
export const MAX_TITLE = 80;
export const MAX_WEEKS = 60;

/** Colori chiari (testo scuro leggibile); il nome della materia è sempre scritto. */
export const PALETTE = ['#f7b7b2', '#f9cf9c', '#f5e79e', '#c9e4a5', '#a8dfc4', '#a9dde6', '#b4ccf2', '#cdbdee', '#eebbdc', '#d9d9d9'] as const;

export interface Slot {
  id: number;
  /** hh:mm */
  start: string;
  end: string;
  isBreak: boolean;
  /** Testo della pausa. */
  label: string;
}

export interface Subject {
  id: number;
  name: string;
  teacher: string;
  room: string;
  color: number;
}

export interface Timetable {
  title: string;
  /** Giorni mostrati, 0 = lunedì. */
  days: readonly number[];
  slots: readonly Slot[];
  subjects: readonly Subject[];
  cells: Readonly<Record<string, number>>;
}

export const cellKey = (slot: number, day: number): string => `${slot}-${day}`;

export function subjectAt(t: Timetable, slot: number, day: number): Subject | undefined {
  const id = t.cells[cellKey(slot, day)];
  return t.subjects.find((s) => s.id === id && s.name.trim() !== '');
}

export function parseClock(text: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  return +m[1] * 60 + +m[2];
}

const clock = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Fascia successiva: parte dalla fine dell'ultima e dura un'ora, senza superare la mezzanotte. */
export function nextSlot(slots: readonly Slot[], id: number): Slot {
  const last = slots.length ? parseClock(slots[slots.length - 1].end) : 8 * 60;
  const valid = last !== null && last < 23 * 60 + 59;
  return { id, start: valid ? clock(last) : '', end: valid ? clock(Math.min(last + 60, 23 * 60 + 59)) : '', isBreak: false, label: '' };
}

export function slotErrors(slots: readonly Slot[]): { row: number; code: 'time' | 'order' | 'overlap' }[] {
  const out: { row: number; code: 'time' | 'order' | 'overlap' }[] = [];
  const done: [number, number][] = [];
  slots.forEach((slot, i) => {
    const start = parseClock(slot.start);
    const end = parseClock(slot.end);
    if (start === null || end === null) out.push({ row: i + 1, code: 'time' });
    else if (end <= start) out.push({ row: i + 1, code: 'order' });
    else {
      if (done.some(([a, b]) => start < b && a < end)) out.push({ row: i + 1, code: 'overlap' });
      done.push([start, end]);
    }
  });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Scena grafica

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  fill: string;
}
export interface Label {
  x: number;
  y: number;
  text: string;
  size: number;
  bold: boolean;
  /** Larghezza disponibile: chi disegna accorcia il testo. */
  width: number;
}
export interface Scene {
  width: number;
  height: number;
  boxes: Box[];
  labels: Label[];
}

const TIME_W = 84;
const DAY_W = 148;
const ROW_H = 58;
const BREAK_H = 26;
const HEAD_H = 28;
const PAD = 12;

export function buildScene(t: Timetable, dayNames: readonly string[]): Scene {
  const width = PAD * 2 + TIME_W + DAY_W * t.days.length;
  const titleH = t.title.trim() ? 34 : 0;
  const boxes: Box[] = [];
  const labels: Label[] = [];
  const label = (x: number, y: number, w: number, text: string, size = 11, bold = false) => {
    if (text) labels.push({ x: x + 6, y, width: w - 10, text, size, bold });
  };
  if (titleH) label(PAD - 6, PAD + 20, width - 2 * PAD, t.title.trim(), 18, true);
  let y = PAD + titleH;
  boxes.push({ x: PAD, y, w: TIME_W, h: HEAD_H, fill: '#eeeeee' });
  t.days.forEach((day, i) => {
    const x = PAD + TIME_W + i * DAY_W;
    boxes.push({ x, y, w: DAY_W, h: HEAD_H, fill: '#eeeeee' });
    label(x, y + 18, DAY_W, dayNames[day], 12, true);
  });
  y += HEAD_H;
  for (const slot of t.slots) {
    const h = slot.isBreak ? BREAK_H : ROW_H;
    boxes.push({ x: PAD, y, w: TIME_W, h, fill: '#ffffff' });
    label(PAD, y + 17, TIME_W, `${slot.start}-${slot.end}`, 11, true);
    if (slot.isBreak) {
      boxes.push({ x: PAD + TIME_W, y, w: DAY_W * t.days.length, h, fill: '#eeeeee' });
      label(PAD + TIME_W, y + 17, DAY_W * t.days.length, slot.label.trim(), 11, true);
    } else {
      t.days.forEach((day, i) => {
        const x = PAD + TIME_W + i * DAY_W;
        const s = subjectAt(t, slot.id, day);
        boxes.push({ x, y, w: DAY_W, h, fill: s ? PALETTE[s.color] : '#ffffff' });
        if (!s) return;
        label(x, y + 18, DAY_W, s.name.trim(), 13, true);
        label(x, y + 34, DAY_W, s.teacher.trim());
        label(x, y + 49, DAY_W, s.room.trim());
      });
    }
    y += h;
  }
  return { width, height: y + PAD, boxes, labels };
}

/** Accorcia finché `measure` sta nella larghezza. */
export function fit(text: string, width: number, measure: (s: string) => number): string {
  if (measure(text) <= width) return text;
  const chars = [...text];
  while (chars.length && measure(chars.join('') + '…') > width) chars.pop();
  return chars.join('') + '…';
}

const xml = (s: string): string =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function toSvg(scene: Scene): string {
  const boxes = scene.boxes.map((b) => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${b.fill}" stroke="#888888"/>`);
  const labels = scene.labels.map((l) => {
    const text = fit(l.text, l.width, (s) => [...s].length * l.size * 0.56);
    return `<text x="${l.x}" y="${l.y}" font-size="${l.size}"${l.bold ? ' font-weight="bold"' : ''} fill="#111111">${xml(text)}</text>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}" font-family="Helvetica, Arial, sans-serif">\n<rect width="100%" height="100%" fill="#ffffff"/>\n${[...boxes, ...labels].join('\n')}\n</svg>\n`;
}

// ---------------------------------------------------------------------------------------------------------------
// ICS

const DAY = 86_400_000;

function parseDay(text: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 1900 || y > 2200) return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date.getTime() / DAY : null;
}

const stamp = (ms: number): string => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, '');

/**
 * Una ripetizione settimanale per ogni casella con una materia, in orario locale («floating»): l'ora resta quella
 * scritta con qualsiasi fuso. `from` è la data da cui partire; `null` se i dati non bastano.
 */
export function buildIcs(t: Timetable, from: string, weeks: number, now: number): string | null {
  const first = parseDay(from);
  if (first === null || !Number.isInteger(weeks) || weeks < 1 || weeks > MAX_WEEKS || slotErrors(t.slots).some((e) => e.code !== 'overlap')) return null;
  const firstWeekday = (new Date(first * DAY).getUTCDay() + 6) % 7;
  const events: string[] = [];
  for (const day of t.days) {
    const date = first + ((day - firstWeekday + 7) % 7);
    for (const slot of t.slots) {
      const s = slot.isBreak ? undefined : subjectAt(t, slot.id, day);
      if (!s) continue;
      const start = date * DAY + parseClock(slot.start)! * 60_000;
      const end = date * DAY + parseClock(slot.end)! * 60_000;
      events.push(
        'BEGIN:VEVENT',
        `UID:${hashHex([from, day, slot.start, slot.end, s.name].join('|'))}@tools.rrstudio.app`,
        `DTSTAMP:${stamp(now)}Z`,
        `DTSTART:${stamp(start)}`,
        `DTEND:${stamp(end)}`,
        `RRULE:FREQ=WEEKLY;COUNT=${weeks}`,
        `SUMMARY:${escapeText(s.name.trim())}`,
        ...(s.room.trim() ? [`LOCATION:${escapeText(s.room.trim())}`] : []),
        ...(s.teacher.trim() ? [`DESCRIPTION:${escapeText(s.teacher.trim())}`] : []),
        'END:VEVENT',
      );
    }
  }
  if (!events.length) return null;
  return joinLines(['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//rrstudio//Tools weekly timetable//EN', 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR']);
}

// Caratteri dei font standard dei PDF (WinAnsi): ASCII, Latin-1 e pochi segni tipografici.
const WIN_ANSI = /[\u0020-\u007e\u00a0-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/;

/** Caratteri (una volta ciascuno) che nel PDF diventano la lettera base o «?». Spazi e controlli non contano. */
export function pdfReplaced(texts: readonly string[]): string[] {
  const out = new Set<string>();
  for (const ch of texts.join(' ').normalize('NFC')) {
    if (!WIN_ANSI.test(ch) && !/[\s\p{Cc}]/u.test(ch)) out.add(ch);
  }
  return [...out];
}
