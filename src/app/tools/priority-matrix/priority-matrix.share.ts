// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import type { Schema } from '../../shared/share-state';
import { IMPACTS, MAX_ITEMS, MAX_TITLE, MODES, cleanTitle, type Card, type Quadrant, type RiceItem } from './priority-matrix';

/** Nel link: modalità e voci scritte dall'utente, una stringa per voce. */
export const SHARE_SCHEMA: Schema = {
  mode: { type: 'enum', values: MODES },
  eisenhower: { type: 'strings', maxItems: MAX_ITEMS, maxLength: MAX_TITLE + 2 },
  effort: { type: 'strings', maxItems: MAX_ITEMS, maxLength: MAX_TITLE + 2 },
  rice: { type: 'strings', maxItems: MAX_ITEMS, maxLength: MAX_TITLE + 80 },
};

export const packCards = (list: readonly Card[]): string[] => list.map((c) => `${c.q}|${c.title}`);

export function unpackCards(list: readonly string[]): Card[] {
  const out: Card[] = [];
  for (const s of list) {
    const m = /^([0-4])\|(.*)$/s.exec(s);
    const title = m ? cleanTitle(m[2]) : '';
    if (m && title) out.push({ id: out.length + 1, q: Number(m[1]) as Quadrant, title });
  }
  return out;
}

const num = (s: string): string => s.replaceAll('|', '').slice(0, 20);

export const packRice = (list: readonly RiceItem[]): string[] =>
  list.map((r) => [num(r.reach), r.impact, num(r.confidence), num(r.effort), r.title].join('|'));

export function unpackRice(list: readonly string[]): RiceItem[] {
  const out: RiceItem[] = [];
  for (const s of list) {
    const parts = s.split('|');
    const title = cleanTitle(parts.slice(4).join('|'));
    const impact = Number(parts[1]);
    if (parts.length < 5 || !title || !(IMPACTS as readonly number[]).includes(impact)) continue;
    out.push({ id: out.length + 1, title, reach: num(parts[0]), impact, confidence: num(parts[2]), effort: num(parts[3]) });
  }
  return out;
}
