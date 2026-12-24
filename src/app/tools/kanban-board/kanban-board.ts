// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Bacheca kanban: operazioni su colonne e schede, file JSON, CSV e Markdown. Logica pura.

export const LIMITS = { columns: 12, cards: 500, title: 200, name: 40, notes: 2000, labels: 8, label: 30, wip: 99, file: 2_000_000, link: 100_000 } as const;
export const FORMAT = 'rrtools-kanban';

export interface Card {
  id: number;
  title: string;
  notes: string;
  labels: string[];
  /** Data «AAAA-MM-GG», oppure «». */
  due: string;
}
export const PRESETS = ['todo', 'doing', 'done'] as const;
export type Preset = (typeof PRESETS)[number];

export interface Column {
  id: number;
  /** «» = nome predefinito, nella lingua della pagina. */
  name: string;
  preset?: Preset;
  /** Limite di lavori in corso; 0 = nessuno. */
  limit: number;
  cards: Card[];
}
export interface Board {
  title: string;
  columns: Column[];
}

export const cardCount = (b: Board): number => b.columns.reduce((s, c) => s + c.cards.length, 0);
const nextId = (b: Board): number => 1 + Math.max(0, ...b.columns.flatMap((c) => [c.id, ...c.cards.map((card) => card.id)]));
const mapColumn = (b: Board, id: number, change: (c: Column) => Column): Board => ({ ...b, columns: b.columns.map((c) => (c.id === id ? change(c) : c)) });

export const emptyBoard = (): Board => ({ title: '', columns: PRESETS.map((preset, i) => ({ id: i + 1, name: '', preset, limit: 0, cards: [] })) });

export function addColumn(b: Board, name: string): Board {
  if (b.columns.length >= LIMITS.columns) return b;
  return { ...b, columns: [...b.columns, { id: nextId(b), name: name.slice(0, LIMITS.name), limit: 0, cards: [] }] };
}
export const editColumn = (b: Board, id: number, change: Partial<Pick<Column, 'name' | 'limit'>>): Board => mapColumn(b, id, (c) => ({ ...c, ...change }));
export const removeColumn = (b: Board, id: number): Board => ({ ...b, columns: b.columns.filter((c) => c.id !== id) });

export function moveColumn(b: Board, id: number, delta: -1 | 1): Board {
  const from = b.columns.findIndex((c) => c.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= b.columns.length) return b;
  const columns = [...b.columns];
  [columns[from], columns[to]] = [columns[to], columns[from]];
  return { ...b, columns };
}

export function addCard(b: Board, columnId: number, title: string): Board {
  const text = title.trim().slice(0, LIMITS.title);
  if (!text || cardCount(b) >= LIMITS.cards) return b;
  const card: Card = { id: nextId(b), title: text, notes: '', labels: [], due: '' };
  return mapColumn(b, columnId, (c) => ({ ...c, cards: [...c.cards, card] }));
}
export const editCard = (b: Board, id: number, change: Partial<Omit<Card, 'id'>>): Board => ({
  ...b,
  columns: b.columns.map((c) => ({ ...c, cards: c.cards.map((card) => (card.id === id ? { ...card, ...change } : card)) })),
});
export const removeCard = (b: Board, id: number): Board => ({ ...b, columns: b.columns.map((c) => ({ ...c, cards: c.cards.filter((card) => card.id !== id) })) });

/** Sposta la scheda nella colonna data, davanti a `before` (in fondo se manca). */
export function moveCard(b: Board, id: number, columnId: number, before: number | null = null): Board {
  const card = b.columns.flatMap((c) => c.cards).find((c) => c.id === id);
  if (!card || before === id || !b.columns.some((c) => c.id === columnId)) return b;
  return mapColumn(removeCard(b, id), columnId, (c) => {
    const at = c.cards.findIndex((o) => o.id === before);
    const cards = [...c.cards];
    cards.splice(at < 0 ? cards.length : at, 0, card);
    return { ...c, cards };
  });
}

export const overLimit = (c: Column): boolean => c.limit > 0 && c.cards.length > c.limit;

export function parseLabels(text: string): string[] {
  const seen = new Map<string, string>();
  for (const part of text.split(',')) {
    const label = part.trim().slice(0, LIMITS.label);
    if (label && !seen.has(label.toLowerCase())) seen.set(label.toLowerCase(), label);
  }
  return [...seen.values()].slice(0, LIMITS.labels);
}

export function isDate(s: string): boolean {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(s) ? Date.parse(s + 'T00:00:00Z') : NaN;
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(s);
}

/** Scaduta: la data è prima di oggi (entrambe «AAAA-MM-GG»). */
export const isOverdue = (due: string, today: string): boolean => !!due && !!today && due < today;

export function matches(card: Card, query: string): boolean {
  const q = query.trim().toLocaleLowerCase();
  return !q || [card.title, card.notes, card.due, ...card.labels].some((s) => s.toLocaleLowerCase().includes(q));
}

export const toJson = (b: Board): string => JSON.stringify({ format: FORMAT, version: 1, ...b }, null, 2) + '\n';

/** Legge un file salvato; null se non è una bacheca valida. Gli identificativi vengono rifatti. */
export function parseBoard(json: string): Board | null {
  if (json.length > LIMITS.file) return null;
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.length <= max ? v : null);
  const root = record(data);
  if (!root || root['format'] !== FORMAT || root['version'] !== 1 || !Array.isArray(root['columns'])) return null;
  const title = text(root['title'], LIMITS.title);
  if (title === null || root['columns'].length > LIMITS.columns) return null;
  let id = 0;
  let cards = 0;
  const columns: Column[] = [];
  for (const raw of root['columns']) {
    const c = record(raw);
    if (!c || !Array.isArray(c['cards'])) return null;
    const name = text(c['name'], LIMITS.name);
    const limit = c['limit'];
    cards += c['cards'].length;
    if (name === null || typeof limit !== 'number' || !Number.isInteger(limit) || limit < 0 || limit > LIMITS.wip || cards > LIMITS.cards) return null;
    const preset = PRESETS.find((p) => p === c['preset']);
    const column: Column = { id: ++id, name, limit, cards: [], ...(preset ? { preset } : {}) };
    for (const item of c['cards']) {
      const k = record(item);
      if (!k) return null;
      const cardTitle = text(k['title'], LIMITS.title);
      const notes = text(k['notes'], LIMITS.notes);
      const due = text(k['due'], 10);
      const labels = k['labels'];
      if (!cardTitle || notes === null || due === null || (due && !isDate(due))) return null;
      if (!Array.isArray(labels) || labels.length > LIMITS.labels || !labels.every((l) => text(l, LIMITS.label) !== null)) return null;
      column.cards.push({ id: ++id, title: cardTitle, notes, due, labels: labels as string[] });
    }
    columns.push(column);
  }
  return { title, columns };
}

/** Campo CSV; i testi che un foglio di calcolo leggerebbe come formula sono preceduti da un apostrofo. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** `names` sono i nomi mostrati delle colonne, nello stesso ordine. */
export function toCsv(b: Board, names: readonly string[], header: readonly string[]): string {
  const rows = [header.map(cell)];
  b.columns.forEach((c, i) => {
    for (const card of c.cards) rows.push([names[i], card.title, card.notes, card.labels.join(', '), card.due].map(cell));
  });
  return rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
}

export function toMarkdown(b: Board, names: readonly string[], title: string): string {
  const out = [`# ${title}`];
  b.columns.forEach((c, i) => {
    out.push('', `## ${names[i]}`, '');
    for (const card of c.cards) {
      const extra = [card.due, ...card.labels.map((l) => `\`${l}\``)].filter(Boolean).join(' ');
      out.push(`- ${card.title}${extra ? ` — ${extra}` : ''}`);
      if (card.notes.trim()) out.push(...card.notes.trim().split(/\r?\n/).map((l) => `  ${l}`));
    }
  });
  return out.join('\n') + '\n';
}
