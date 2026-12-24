// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Logica pura dell'organigramma: lettura (testo rientrato o tabella), disposizione ad albero, disegno dell'SVG.
import { PALETTE, escapeXml } from '../chart-maker/chart-maker';

export const MAX_PEOPLE = 300;
export const MAX_TEXT = 20_000;

export interface Person {
  name: string;
  role: string;
  /** Posizione del responsabile nell'elenco, -1 per chi non ne ha. */
  manager: number;
}

export type Warning = { code: 'unknown'; name: string; manager: string } | { code: 'cycle'; names: string[] };

export interface Org {
  people: Person[];
  warnings: Warning[];
}

export type OrgErrorCode = 'empty' | 'many' | 'ambiguous';
export class OrgError extends Error {
  constructor(
    readonly code: OrgErrorCode,
    readonly detail = '',
  ) {
    super(code);
  }
}

const check = (people: Person[]) => {
  if (!people.length) throw new OrgError('empty');
  if (people.length > MAX_PEOPLE) throw new OrgError('many');
};

/** Testo rientrato: una persona per riga, «Nome | ruolo» o «Nome - ruolo»; il rientro indica il responsabile. */
export function parseIndented(text: string): Org {
  const people: Person[] = [];
  const stack: { indent: number; index: number }[] = [];
  for (const line of text.split(/\r\n?|\n/)) {
    if (!line.trim()) continue;
    const indent = /^[ \t]*/.exec(line)![0].replace(/\t/g, '    ').length;
    const body = line.trim().replace(/^[-*•]\s+/, '');
    const split = /\s*\|\s*|\s+[-–—]\s+/.exec(body);
    const name = split ? body.slice(0, split.index).trim() : body;
    const role = split ? body.slice(split.index + split[0].length).trim() : '';
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    people.push({ name: name || role, role: name ? role : '', manager: stack.length ? stack[stack.length - 1].index : -1 });
    stack.push({ indent, index: people.length - 1 });
    if (people.length > MAX_PEOPLE) break;
  }
  check(people);
  return { people, warnings: [] };
}

const HEADERS = {
  name: ['nome', 'name', 'persona', 'person', 'dipendente', 'employee'],
  role: ['ruolo', 'role', 'titolo', 'title', 'mansione', 'qualifica', 'job title'],
  manager: ['responsabile', 'manager', 'capo', 'boss', 'riporta a', 'reports to'],
};

const key = (s: string) => s.trim().toLocaleLowerCase('it');

/** Tabella «nome, ruolo, responsabile»; con l'intestazione riconosciuta le colonne possono stare in qualsiasi ordine. */
export function parseRows(matrix: readonly (readonly string[])[]): Org {
  const rows = matrix.filter((r) => r.some((c) => c.trim()));
  let columns = { name: 0, role: 1, manager: 2 };
  const head = (rows[0] ?? []).map(key);
  const found = { name: head.findIndex((h) => HEADERS.name.includes(h)), role: head.findIndex((h) => HEADERS.role.includes(h)), manager: head.findIndex((h) => HEADERS.manager.includes(h)) };
  const header = found.name >= 0 && (found.manager >= 0 || found.role >= 0);
  if (header) columns = found;
  const body = rows
    .slice(header ? 1 : 0)
    .map((r) => ({ name: (r[columns.name] ?? '').trim(), role: (r[columns.role] ?? '').trim(), boss: (r[columns.manager] ?? '').trim() }))
    .filter((r) => r.name);
  const people: Person[] = body.map((r) => ({ name: r.name, role: r.role, manager: -1 }));
  check(people);

  const byName = new Map<string, number[]>();
  people.forEach((p, i) => byName.set(key(p.name), [...(byName.get(key(p.name)) ?? []), i]));
  const warnings: Warning[] = [];
  body.forEach((r, i) => {
    if (!r.boss) return;
    const matches = byName.get(key(r.boss));
    if (!matches) warnings.push({ code: 'unknown', name: r.name, manager: r.boss });
    else if (matches.length > 1) throw new OrgError('ambiguous', r.boss);
    else people[i].manager = matches[0];
  });
  warnings.push(...breakCycles(people));
  return { people, warnings };
}

/** Ogni ciclo di responsabili si segnala e si apre togliendo il responsabile alla prima persona del ciclo. */
export function breakCycles(people: Person[]): Warning[] {
  const warnings: Warning[] = [];
  const done = new Set<number>();
  for (let start = 0; start < people.length; start++) {
    const path: number[] = [];
    const seen = new Set<number>();
    let i = start;
    while (i >= 0 && !done.has(i) && !seen.has(i)) {
      seen.add(i);
      path.push(i);
      i = people[i].manager;
    }
    if (i >= 0 && seen.has(i)) {
      const cycle = path.slice(path.indexOf(i));
      warnings.push({ code: 'cycle', names: cycle.map((j) => people[j].name) });
      people[Math.min(...cycle)].manager = -1;
    }
    for (const j of path) done.add(j);
  }
  return warnings;
}

/** A capo per parole in al massimo `lines` righe di `width` caratteri; il resto si tronca con «…». */
export function wrap(s: string, width = 22, lines = 2): string[] {
  const out: string[] = [];
  let line: string[] = [];
  for (const word of s.split(/\s+/).filter(Boolean)) {
    let chars = [...word];
    if (line.length && line.length + 1 + chars.length <= width) {
      line.push(' ', ...chars);
      continue;
    }
    if (line.length) out.push(line.join(''));
    while (chars.length > width) {
      out.push(chars.slice(0, width).join(''));
      chars = chars.slice(width);
    }
    line = chars;
  }
  if (line.length) out.push(line.join(''));
  if (out.length <= lines) return out;
  const last = [...out[lines - 1]].slice(0, width - 1).join('');
  return [...out.slice(0, lines - 1), last + '…'];
}

export type Orientation = 'vertical' | 'horizontal';

export interface Box {
  x: number;
  y: number;
  /** Ramo (figlio di un vertice) per il colore; -1 per i vertici. */
  branch: number;
  name: string[];
  role: string[];
}

export interface Layout {
  boxes: Box[];
  links: string[];
  boxW: number;
  boxH: number;
  width: number;
  height: number;
}

const BOX_W = 180;
const SIBLING = 20;
const LEVEL = 44;
const PAD = 16;

/**
 * Disposizione ad albero: ogni sottoalbero occupa una fascia tutta sua (mai sovrapposizioni) e il responsabile
 * sta al centro fra il primo e l'ultimo collaboratore.
 */
export function layout(people: readonly Person[], orientation: Orientation): Layout {
  const vertical = orientation === 'vertical';
  const texts = people.map((p) => ({ name: wrap(p.name), role: wrap(p.role, 25) }));
  const boxH = 20 + Math.max(...texts.map((t) => t.name.length * 17 + t.role.length * 15));
  const children = people.map(() => [] as number[]);
  const roots: number[] = [];
  people.forEach((p, i) => (p.manager < 0 ? roots : children[p.manager]).push(i));

  // «across» è l'asse dei fratelli, «down» quello dei livelli
  const across = vertical ? BOX_W : boxH;
  const down = vertical ? boxH : BOX_W;
  const span: number[] = [];
  const measure = (i: number): number => {
    const kids = children[i].reduce((s, c) => s + measure(c), 0) + SIBLING * Math.max(0, children[i].length - 1);
    return (span[i] = Math.max(across, kids));
  };
  roots.forEach(measure);

  const position: { a: number; d: number; branch: number }[] = [];
  let branches = 0;
  let depthMax = 0;
  const place = (i: number, from: number, depth: number, branch: number): number => {
    depthMax = Math.max(depthMax, depth);
    const kids = children[i];
    const kidsSpan = kids.reduce((s, c) => s + span[c], 0) + SIBLING * Math.max(0, kids.length - 1);
    let cursor = from + (span[i] - kidsSpan) / 2;
    const centers = kids.map((c) => {
      const center = place(c, cursor, depth + 1, depth === 0 ? branches++ : branch);
      cursor += span[c] + SIBLING;
      return center;
    });
    const center = centers.length ? (centers[0] + centers[centers.length - 1]) / 2 : from + span[i] / 2;
    position[i] = { a: center - across / 2, d: PAD + depth * (down + LEVEL), branch };
    return center;
  };
  let cursor = PAD;
  for (const root of roots) {
    place(root, cursor, 0, -1);
    cursor += span[root] + SIBLING * 2;
  }

  const xy = (a: number, d: number) => (vertical ? `${a} ${d}` : `${d} ${a}`);
  const links: string[] = [];
  people.forEach((p, i) => {
    if (p.manager < 0) return;
    const from = position[p.manager];
    const to = position[i];
    const fromA = from.a + across / 2;
    const toA = to.a + across / 2;
    const middle = to.d - LEVEL / 2;
    links.push(`M${xy(fromA, from.d + down)}L${xy(fromA, middle)}L${xy(toA, middle)}L${xy(toA, to.d)}`);
  });
  const sizeA = cursor - SIBLING * 2 + PAD;
  const sizeD = PAD * 2 + (depthMax + 1) * down + depthMax * LEVEL;
  return {
    boxes: people.map((_, i) => ({
      x: vertical ? position[i].a : position[i].d,
      y: vertical ? position[i].d : position[i].a,
      branch: position[i].branch,
      ...texts[i],
    })),
    links,
    boxW: BOX_W,
    boxH,
    width: Math.ceil(vertical ? sizeA : sizeD),
    height: Math.ceil(vertical ? sizeD : sizeA),
  };
}

export function orgSvg(l: Layout, colors: boolean): string {
  const links = l.links.map((d) => `<path d="${d}" fill="none" stroke="#666666" stroke-width="1.5"/>`).join('');
  const boxes = l.boxes
    .map((b) => {
      const color = colors && b.branch >= 0 ? PALETTE[b.branch % PALETTE.length] : '#333333';
      const cx = b.x + l.boxW / 2;
      let y = b.y + (l.boxH - b.name.length * 17 - b.role.length * 15) / 2 + 2;
      const lines = [
        ...b.name.map((t) => ({ t, h: 17, attrs: 'font-weight="bold"' })),
        ...b.role.map((t) => ({ t, h: 15, attrs: 'font-size="11" fill="#444444"' })),
      ]
        .map(({ t, h, attrs }) => {
          y += h;
          return `<text x="${cx}" y="${y - 4}" text-anchor="middle" ${attrs}>${escapeXml(t)}</text>`;
        })
        .join('');
      return (
        `<rect x="${b.x}" y="${b.y}" width="${l.boxW}" height="${l.boxH}" rx="8" fill="${color}" fill-opacity="${colors && b.branch >= 0 ? 0.14 : 0.04}"/>` +
        `<rect x="${b.x}" y="${b.y}" width="${l.boxW}" height="${l.boxH}" rx="8" fill="none" stroke="${color}" stroke-width="2"/>` +
        lines
      );
    })
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${l.width}" height="${l.height}" viewBox="0 0 ${l.width} ${l.height}" font-family="sans-serif" font-size="13" fill="#111111">` +
    `<rect width="${l.width}" height="${l.height}" fill="#ffffff"/>${links}${boxes}</svg>`
  );
}

/** Dimensioni del PNG: doppie, ma entro i limiti del canvas dei browser. */
export function pngSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(2, 8000 / Math.max(width, height), Math.sqrt(16_000_000 / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale)), height: Math.max(1, Math.floor(height * scale)) };
}
