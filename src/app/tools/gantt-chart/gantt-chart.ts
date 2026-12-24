// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Logica del diagramma di Gantt: calendario in UTC (giorni interi), dipendenze fine-inizio, scena grafica e CSV. */

export interface TaskInput {
  name: string;
  group: string;
  /** aaaa-mm-gg, vuoto se la decide la dipendenza. */
  start: string;
  /** Giorni; se vuota vale `end`. */
  duration: string;
  end: string;
  progress: string;
  /** Numeri di riga (da 1) separati da virgole. */
  deps: string;
  milestone: boolean;
}

export const VIEWS = ['days', 'weeks', 'months'] as const;
export type View = (typeof VIEWS)[number];

export const MAX_TASKS = 200;
export const MAX_DURATION = 3650;
export const MAX_SPAN = 3660;
export const MAX_HOLIDAYS = 200;
export const MAX_NAME = 80;

export type TaskError = 'name' | 'start' | 'noStart' | 'duration' | 'end' | 'noEnd' | 'endBefore' | 'noWorkdays' | 'progress' | 'depBad' | 'cycle' | 'depError' | 'range';

export interface Task {
  /** Numero di riga, da 1. */
  n: number;
  name: string;
  group: string;
  /** Giorni dal 1970-01-01 (estremi compresi). */
  start: number;
  end: number;
  /** Giorni contati (lavorativi se l'opzione è attiva); 0 per i traguardi. */
  duration: number;
  progress: number;
  deps: number[];
  milestone: boolean;
  /** L'inizio scritto è stato spostato avanti da una dipendenza. */
  pushed: boolean;
}

export interface Schedule {
  tasks: Task[];
  errors: { n: number; code: TaskError }[];
  /** Primo ciclo trovato, come numeri di riga (il primo ripetuto in coda). */
  cycle: number[];
  tooWide: boolean;
}

export interface CalendarRules {
  workdays: boolean;
  holidays: ReadonlySet<number>;
}

const DAY = 86_400_000;

/** aaaa-mm-gg oppure gg/mm/aaaa → giorno assoluto; null se la data non esiste. */
export function parseDay(text: string): number | null {
  const t = text.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!iso && !dmy) return null;
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : [+dmy![3], +dmy![2], +dmy![1]];
  if (y < 1900 || y > 2200) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.getTime() / DAY : null;
}

export const isoDay = (day: number): string => new Date(day * DAY).toISOString().slice(0, 10);
/** 0 = domenica. */
export const weekdayOf = (day: number): number => new Date(day * DAY).getUTCDay();

export function parseHolidays(text: string): { days: Set<number>; invalid: string[] } {
  const days = new Set<number>();
  const invalid: string[] = [];
  for (const token of text.split(/[\s,;]+/).filter(Boolean).slice(0, MAX_HOLIDAYS)) {
    const day = parseDay(token);
    if (day === null) invalid.push(token);
    else days.add(day);
  }
  return { days, invalid };
}

export function isWorkday(day: number, rules: CalendarRules): boolean {
  if (!rules.workdays) return true;
  const wd = weekdayOf(day);
  return wd !== 0 && wd !== 6 && !rules.holidays.has(day);
}

function nextWorkday(day: number, rules: CalendarRules): number {
  while (!isWorkday(day, rules)) day++;
  return day;
}

export const emptyTask = (): TaskInput => ({ name: '', group: '', start: '', duration: '', end: '', progress: '', deps: '', milestone: false });

const isBlank = (t: TaskInput): boolean => !t.milestone && [t.name, t.group, t.start, t.duration, t.end, t.progress, t.deps].every((v) => !v.trim());

function parseDeps(text: string, self: number, count: number): number[] | null {
  const out = new Set<number>();
  for (const token of text.split(/[\s,;]+/).filter(Boolean)) {
    const n = /^\d{1,3}$/.test(token) ? Number(token) : 0;
    if (n < 1 || n > count || n === self) return null;
    out.add(n);
  }
  return [...out];
}

/** Primo ciclo nel grafo delle dipendenze (numeri di riga), vuoto se non ce ne sono; `inCycle` raccoglie tutti i nodi su un ciclo. */
function findCycles(deps: readonly number[][]): { first: number[]; inCycle: Set<number> } {
  const state = new Array<number>(deps.length).fill(0);
  const stack: number[] = [];
  const inCycle = new Set<number>();
  let first: number[] = [];
  const visit = (i: number): void => {
    state[i] = 1;
    stack.push(i);
    for (const d of deps[i]) {
      const j = d - 1;
      if (state[j] === 1) {
        const loop = stack.slice(stack.indexOf(j));
        loop.forEach((k) => inCycle.add(k + 1));
        // nell'ordine di esecuzione: da chi viene prima a chi dipende
        if (!first.length) first = [j, ...loop.slice(1).reverse(), j].map((k) => k + 1);
      } else if (state[j] === 0) visit(j);
    }
    stack.pop();
    state[i] = 2;
  };
  deps.forEach((_, i) => state[i] === 0 && visit(i));
  return { first, inCycle };
}

/** Calcola date e durate. Le righe completamente vuote si ignorano (ma contano nella numerazione). */
export function schedule(inputs: readonly TaskInput[], rules: CalendarRules): Schedule {
  const list = inputs.slice(0, MAX_TASKS);
  const parsed = list.map((t, i) => (isBlank(t) ? [] : parseDeps(t.deps, i + 1, list.length)));
  const deps = parsed.map((d) => d ?? []);
  const { first: cycle, inCycle } = findCycles(deps);
  const errors: Schedule['errors'] = [];
  const memo = new Map<number, Task | null>();

  const compute = (n: number): Task | null => {
    const cached = memo.get(n);
    if (cached !== undefined) return cached;
    memo.set(n, null);
    const t = list[n - 1];
    if (isBlank(t)) return null;
    const fail = (code: TaskError): null => {
      errors.push({ n, code });
      return null;
    };
    if (parsed[n - 1] === null) return fail('depBad');
    if (inCycle.has(n)) return fail('cycle');
    if (!t.name.trim()) return fail('name');
    let after: number | null = null;
    for (const d of deps[n - 1]) {
      const p = compute(d);
      if (!p) return fail('depError');
      // dopo un traguardo si può iniziare lo stesso giorno, dopo un'attività dal giorno seguente
      after = Math.max(after ?? -Infinity, p.milestone ? p.start : p.end + 1);
    }
    const own = parseDay(t.start);
    if (own === null && t.start.trim()) return fail('start');
    if (own === null && after === null) return fail('noStart');
    const start = nextWorkday(Math.max(own ?? -Infinity, after ?? -Infinity), rules);
    let end = start;
    let duration = 0;
    if (!t.milestone) {
      if (t.duration.trim()) {
        duration = /^\d+$/.test(t.duration.trim()) ? Number(t.duration) : 0;
        if (duration < 1 || duration > MAX_DURATION) return fail('duration');
        for (let k = 1; k < duration; k++) end = nextWorkday(end + 1, rules);
      } else if (t.end.trim()) {
        const last = parseDay(t.end);
        if (last === null) return fail('end');
        if (last < start) return fail('endBefore');
        if (last - start > MAX_SPAN) return fail('range');
        for (let d = start; d <= last; d++) {
          if (isWorkday(d, rules)) {
            duration++;
            end = d;
          }
        }
        if (!duration) return fail('noWorkdays');
      } else return fail('noEnd');
    }
    if (end - start > MAX_SPAN) return fail('range');
    const text = t.progress.trim().replace(/%$/, '').trim();
    const progress = text === '' ? 0 : /^\d{1,3}$/.test(text) ? Number(text) : -1;
    if (progress < 0 || progress > 100) return fail('progress');
    const task: Task = {
      n,
      name: t.name.trim().slice(0, MAX_NAME),
      group: t.group.trim().slice(0, MAX_NAME),
      start,
      end,
      duration,
      progress,
      deps: deps[n - 1],
      milestone: t.milestone,
      pushed: own !== null && after !== null && after > own,
    };
    memo.set(n, task);
    return task;
  };

  const tasks = list.map((_, i) => compute(i + 1)).filter((t): t is Task => t !== null);
  const tooWide = tasks.length > 0 && Math.max(...tasks.map((t) => t.end)) - Math.min(...tasks.map((t) => t.start)) > MAX_SPAN;
  errors.sort((a, b) => a.n - b.n);
  return { tasks, errors, cycle, tooWide };
}

/** Toglie la riga `n` e rinumera le dipendenze delle altre. */
export function removeTask<T extends TaskInput>(tasks: readonly T[], n: number): T[] {
  return tasks
    .filter((_, i) => i !== n - 1)
    .map((t) => ({
      ...t,
      deps: t.deps
        .split(/[\s,;]+/)
        .filter((d) => d && Number(d) !== n)
        .map((d) => (/^\d+$/.test(d) && Number(d) > n ? String(Number(d) - 1) : d))
        .join(', '),
    }));
}

// ---------------------------------------------------------------------------------------------------------------
// Scena grafica: una sola descrizione per anteprima, SVG, PNG e PDF

export type Role = 'bg' | 'off' | 'grid' | 'group' | 'bar' | 'done' | 'milestone' | 'dep' | 'text' | 'muted' | 'strong';

export type Shape =
  | { kind: 'rect'; role: Role; x: number; y: number; w: number; h: number }
  | { kind: 'line'; role: Role; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'poly'; role: Role; points: [number, number][] }
  | { kind: 'text'; role: Role; x: number; y: number; size: number; text: string; bold?: boolean };

export interface Scene {
  width: number;
  height: number;
  shapes: Shape[];
}

export type Row = { kind: 'group'; name: string; start: number; end: number } | { kind: 'task'; task: Task };

/** Righe del grafico: gruppi nell'ordine di prima comparsa, ciascuno con le sue attività. */
export function chartRows(tasks: readonly Task[]): Row[] {
  const groups = new Map<string, Task[]>();
  for (const t of tasks) groups.set(t.group, [...(groups.get(t.group) ?? []), t]);
  return [...groups].flatMap(([name, list]) => [
    ...(name ? [{ kind: 'group' as const, name, start: Math.min(...list.map((t) => t.start)), end: Math.max(...list.map((t) => t.end)) }] : []),
    ...list.map((task) => ({ kind: 'task' as const, task })),
  ]);
}

export const DAY_WIDTH: Record<View, number> = { days: 24, weeks: 9, months: 3 };
export const LABEL_WIDTH = 220;
export const ROW = 26;
export const HEAD = 44;

const monthStart = (day: number, plus = 0): number => {
  const d = new Date(day * DAY);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + plus, 1) / DAY;
};
const monday = (day: number): number => day - ((weekdayOf(day) + 6) % 7);

export function timeRange(tasks: readonly Task[], view: View): { from: number; to: number } {
  const min = Math.min(...tasks.map((t) => t.start));
  const max = Math.max(...tasks.map((t) => t.end));
  if (view === 'days') return { from: min - 1, to: max + 3 };
  if (view === 'weeks') return { from: monday(min), to: monday(max) + 13 };
  return { from: monthStart(min), to: monthStart(max, 2) - 1 };
}

/** Accorcia il testo a una larghezza stimata (carattere medio ≈ 0,56 del corpo). */
export function clip(text: string, width: number, size: number): string {
  const max = Math.max(1, Math.floor(width / (size * 0.56)));
  const chars = [...text];
  return chars.length <= max ? text : chars.slice(0, max - 1).join('') + '…';
}

export interface SceneOptions {
  view: View;
  rules: CalendarRules;
  /** Dodici abbreviazioni dei mesi. */
  months: readonly string[];
  /** Intestazione della colonna dei nomi. */
  heading: string;
  /** Righe da disegnare (per la stampa a pagine); tutte se assente. */
  slice?: { from: number; to: number };
  /** Tratto dell'asse del tempo (giorni compresi); tutto se assente. I nomi restano su ogni tratto. */
  window?: { from: number; to: number };
}

export function buildScene(tasks: readonly Task[], o: SceneOptions): Scene {
  const all = chartRows(tasks);
  const rows = o.slice ? all.slice(o.slice.from, o.slice.to) : all;
  const { from, to } = o.window ?? timeRange(tasks, o.view);
  const dw = DAY_WIDTH[o.view];
  const width = LABEL_WIDTH + (to - from + 1) * dw;
  const height = HEAD + rows.length * ROW;
  const x = (day: number) => LABEL_WIDTH + (day - from) * dw;
  const shapes: Shape[] = [{ kind: 'rect', role: 'bg', x: 0, y: 0, w: width, h: height }];
  const vline = (at: number, y1 = 0) => shapes.push({ kind: 'line', role: 'grid', x1: at, y1, x2: at, y2: height });
  const label = (role: Role, at: number, y: number, text: string, size = 11, bold = false) => shapes.push({ kind: 'text', role, x: at, y, size, text, bold });

  if (o.view !== 'months') {
    for (let d = from; d <= to; d++) {
      const off = o.rules.workdays ? !isWorkday(d, o.rules) : weekdayOf(d) === 0 || weekdayOf(d) === 6;
      if (off) shapes.push({ kind: 'rect', role: 'off', x: x(d), y: HEAD, w: dw, h: height - HEAD });
    }
  }
  // intestazione: sopra mesi (o anni), sotto giorni, settimane o mesi
  for (let d = monthStart(from); d <= to; d = monthStart(d, 1)) {
    const date = new Date(d * DAY);
    const month = o.months[date.getUTCMonth()];
    const at = x(Math.max(d, from));
    const room = x(Math.min(monthStart(d, 1), to + 1)) - at;
    if (o.view === 'months') {
      vline(at, HEAD / 2);
      if (room > 24) label('muted', at + 4, 36, clip(month, room - 4, 11));
      if (date.getUTCMonth() === 0 || d <= from) {
        vline(at);
        label('text', at + 4, 16, String(date.getUTCFullYear()), 11, true);
      }
    } else {
      vline(at, 0);
      if (room > 40) label('text', at + 4, 16, clip(`${month} ${date.getUTCFullYear()}`, room - 4, 11), 11, true);
    }
  }
  if (o.view === 'days') {
    for (let d = from; d <= to; d++) {
      vline(x(d), HEAD / 2);
      label('muted', x(d) + 5, 36, String(new Date(d * DAY).getUTCDate()), 10);
    }
  } else if (o.view === 'weeks') {
    for (let d = from; d <= to; d += 7) {
      vline(x(d), HEAD / 2);
      label('muted', x(d) + 4, 36, String(new Date(d * DAY).getUTCDate()), 10);
    }
  }
  label('text', 8, 28, o.heading, 12, true);
  shapes.push({ kind: 'line', role: 'grid', x1: 0, y1: HEAD, x2: width, y2: HEAD });
  shapes.push({ kind: 'line', role: 'grid', x1: LABEL_WIDTH, y1: 0, x2: LABEL_WIDTH, y2: height });

  const at = new Map<number, { task: Task; y: number }>();
  rows.forEach((row, i) => {
    const y = HEAD + i * ROW;
    shapes.push({ kind: 'line', role: 'grid', x1: 0, y1: y + ROW, x2: width, y2: y + ROW });
    if (row.kind === 'group') {
      label('strong', 8, y + 17, clip(row.name, LABEL_WIDTH - 16, 12), 12, true);
      shapes.push({ kind: 'rect', role: 'group', x: x(row.start), y: y + 10, w: (row.end - row.start + 1) * dw, h: 5 });
      return;
    }
    const t = row.task;
    at.set(t.n, { task: t, y: y + ROW / 2 });
    label('text', t.group ? 18 : 8, y + 17, clip(`${t.n}. ${t.name}`, LABEL_WIDTH - (t.group ? 26 : 16), 12), 12);
    if (t.milestone) {
      const cx = x(t.start);
      const cy = y + ROW / 2;
      shapes.push({ kind: 'poly', role: 'milestone', points: [[cx, cy - 8], [cx + 8, cy], [cx, cy + 8], [cx - 8, cy]] });
    } else {
      const w = (t.end - t.start + 1) * dw;
      shapes.push({ kind: 'rect', role: 'bar', x: x(t.start), y: y + 6, w, h: 14 });
      if (t.progress) shapes.push({ kind: 'rect', role: 'done', x: x(t.start), y: y + 9, w: (w * t.progress) / 100, h: 8 });
    }
  });

  // frecce fine-inizio (solo se entrambe le righe sono in questa pagina)
  for (const { task, y } of at.values()) {
    for (const dep of task.deps) {
      const p = at.get(dep);
      if (!p) continue;
      const x1 = p.task.milestone ? x(p.task.start) : x(p.task.end + 1);
      const x2 = x(task.start) - (task.milestone ? 8 : 0);
      const down = y > p.y ? 1 : -1;
      const turn = y - down * (ROW / 2);
      const points: [number, number][] =
        x2 - x1 >= 10
          ? [[x1, p.y], [x1 + 5, p.y], [x1 + 5, y], [x2, y]]
          : [[x1, p.y], [x1 + 5, p.y], [x1 + 5, turn], [x2 - 8, turn], [x2 - 8, y], [x2, y]];
      for (let i = 1; i < points.length; i++) {
        shapes.push({ kind: 'line', role: 'dep', x1: points[i - 1][0], y1: points[i - 1][1], x2: points[i][0], y2: points[i][1] });
      }
      shapes.push({ kind: 'poly', role: 'dep', points: [[x2, y], [x2 - 5, y - 4], [x2 - 5, y + 4]] });
    }
  }
  return { width, height, shapes: o.window ? clipToAxis(shapes, width) : shapes };
}

/** Toglie o taglia ciò che esce dall'area del tempo, per non invadere la colonna dei nomi né il margine. */
function clipToAxis(shapes: readonly Shape[], width: number): Shape[] {
  const inside = (x: number) => Math.min(width, Math.max(LABEL_WIDTH, x));
  return shapes.flatMap((s): Shape[] => {
    // il fondo, le righe orizzontali intere e i testi dei nomi partono dalla colonna di sinistra
    if ((s.kind === 'rect' && s.role === 'bg') || (s.kind === 'text' && s.x < LABEL_WIDTH) || (s.kind === 'line' && s.x1 === 0)) return [s];
    if (s.kind === 'text') return s.x < width ? [s] : [];
    if (s.kind === 'rect') {
      const x = inside(s.x);
      const w = inside(s.x + s.w) - x;
      return w > 0 ? [{ ...s, x, w }] : [];
    }
    if (s.kind === 'line') {
      const [a, b] = [Math.min(s.x1, s.x2), Math.max(s.x1, s.x2)];
      return b < LABEL_WIDTH || a > width ? [] : [{ ...s, x1: inside(s.x1), x2: inside(s.x2) }];
    }
    const centre = (Math.min(...s.points.map((p) => p[0])) + Math.max(...s.points.map((p) => p[0]))) / 2;
    return centre >= LABEL_WIDTH - 3 && centre < width - 3 ? [s] : [];
  });
}

/** A4 orizzontale in punti. */
export const PDF_PAGE = { width: 841.89, height: 595.28, margin: 28 } as const;
/** Sotto questa scala i testi non si leggono più: si divide l'asse del tempo su più pagine. */
export const PDF_MIN_SCALE = 0.7;

export interface PdfLayout {
  scale: number;
  /** Una voce per pagina: righe e tratto di tempo. */
  pages: { slice: { from: number; to: number }; window: { from: number; to: number } }[];
}

export function pdfLayout(tasks: readonly Task[], view: View): PdfLayout {
  const usable = PDF_PAGE.width - 2 * PDF_PAGE.margin;
  const { from, to } = timeRange(tasks, view);
  const dw = DAY_WIDTH[view];
  const fitted = usable / (LABEL_WIDTH + (to - from + 1) * dw);
  const scale = Math.max(PDF_MIN_SCALE, Math.min(1, fitted));
  let span = to - from + 1;
  if (fitted < PDF_MIN_SCALE) {
    span = Math.floor((usable / scale - LABEL_WIDTH) / dw);
    // nella vista a settimane ogni pagina comincia di lunedì
    if (view === 'weeks') span -= span % 7;
  }
  const perPage = Math.max(1, Math.floor(((PDF_PAGE.height - 2 * PDF_PAGE.margin) / scale - HEAD) / ROW));
  const total = chartRows(tasks).length;
  const pages: PdfLayout['pages'] = [];
  for (let row = 0; row < total; row += perPage) {
    for (let day = from; day <= to; day += span) {
      pages.push({ slice: { from: row, to: row + perPage }, window: { from: day, to: Math.min(to, day + span - 1) } });
    }
  }
  return { scale, pages };
}

/** Colori dell'esportazione (fondo chiaro; barra chiara e avanzamento scuro restano distinti anche in grigio). */
export const COLORS: Record<Role, string> = {
  bg: '#ffffff',
  off: '#f0f0f0',
  grid: '#d8d8d8',
  group: '#333333',
  bar: '#9ab8e0',
  done: '#1f4e8c',
  milestone: '#a3480c',
  dep: '#555555',
  text: '#1a1a1a',
  muted: '#555555',
  strong: '#000000',
};

const xml = (s: string): string =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '')
    .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function toSvg(scene: Scene): string {
  const body = scene.shapes.map((s) => {
    const c = COLORS[s.role];
    switch (s.kind) {
      case 'rect':
        return `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="${c}"/>`;
      case 'line':
        return `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" stroke="${c}"/>`;
      case 'poly':
        return `<polygon points="${s.points.map((p) => p.join(',')).join(' ')}" fill="${c}"/>`;
      case 'text':
        return `<text x="${s.x}" y="${s.y}" font-size="${s.size}"${s.bold ? ' font-weight="bold"' : ''} fill="${c}">${xml(s.text)}</text>`;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}" font-family="Helvetica, Arial, sans-serif">\n${body.join('\n')}\n</svg>\n`;
}

/** Scala del PNG: doppia risoluzione, ridotta se la tela supererebbe i limiti dei browser. */
export function pngScale(width: number, height: number): number {
  return Math.min(2, 16000 / width, 16000 / height, Math.sqrt(16_000_000 / (width * height)));
}

// ---------------------------------------------------------------------------------------------------------------
// CSV

export const CSV_FIELDS = ['n', 'name', 'group', 'start', 'duration', 'end', 'progress', 'depends', 'milestone'] as const;

const ALIASES: Record<keyof TaskInput, string[]> = {
  name: ['name', 'nome', 'attività', 'attivita', 'task'],
  group: ['group', 'gruppo'],
  start: ['start', 'inizio'],
  duration: ['duration', 'durata'],
  end: ['end', 'fine'],
  progress: ['progress', 'avanzamento'],
  deps: ['depends', 'dependencies', 'dipende', 'dipendenze'],
  milestone: ['milestone', 'traguardo'],
};

/** Righe CSV con intestazione → attività. null se manca la colonna del nome. */
export function fromCsv(rows: readonly string[][]): { tasks: TaskInput[]; dropped: number } | null {
  if (!rows.length) return null;
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const column = (key: keyof TaskInput) => header.findIndex((h) => ALIASES[key].includes(h));
  if (column('name') < 0) return null;
  const tasks = rows.slice(1, MAX_TASKS + 1).map((row) => {
    const get = (key: keyof TaskInput) => (row[column(key)] ?? '').trim().replace(/^'(?=[=+\-@])/, '');
    const date = (key: 'start' | 'end') => {
      const day = parseDay(get(key));
      return day === null ? get(key) : isoDay(day);
    };
    return {
      name: get('name').slice(0, MAX_NAME),
      group: get('group').slice(0, MAX_NAME),
      start: date('start'),
      duration: get('duration'),
      end: date('end'),
      progress: get('progress'),
      deps: get('deps'),
      milestone: /^(1|x|s[iì]|yes|true|vero)$/i.test(get('milestone')),
    };
  });
  return { tasks, dropped: Math.max(0, rows.length - 1 - MAX_TASKS) };
}

/** Righe da esportare: i dati scritti, con date e durata calcolate dove ci sono (reimportabili). */
export function toCsvRows(inputs: readonly TaskInput[], tasks: readonly Task[], header: readonly string[]): string[][] {
  const computed = new Map(tasks.map((t) => [t.n, t]));
  return [
    [...header],
    ...inputs.map((input, i) => {
      const t = computed.get(i + 1);
      return [
        String(i + 1),
        input.name,
        input.group,
        input.start,
        t && !input.milestone ? String(t.duration) : input.duration,
        t ? isoDay(t.end) : input.end,
        input.progress,
        input.deps,
        input.milestone ? '1' : '',
      ];
    }),
  ];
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
