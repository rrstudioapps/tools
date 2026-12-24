// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Mappa mentale da un elenco rientrato o Markdown: lettura, disposizione, SVG, Markdown e OPML. Logica pura.
import { escapeXml } from '../chart-maker/chart-maker';
import { wrap } from '../org-chart/org-chart';

export const LIMITS = { text: 30_000, nodes: 500, depth: 12, label: 200, file: 500_000 } as const;

export interface Node {
  /** Posizione nell'albero («0.2.1»); la radice è «». */
  id: string;
  label: string;
  children: Node[];
}

export type ErrorCode = 'many' | 'deep' | 'opml' | 'size';
export class MindError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

const inline = (s: string): string =>
  s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/(?<![\p{L}\p{N}])([*_])(?=\S)(.*?\S)\1(?![\p{L}\p{N}])/gu, '$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

/** Costruisce l'albero; con più voci al primo livello le raccoglie sotto `title`. null se non c'è testo. */
export function parseOutline(source: string, title: string): Node | null {
  if (source.length > LIMITS.text) throw new MindError('size');
  const top: Node = { id: '', label: title, children: [] };
  // «rango» cresce scendendo: i titoli Markdown (1-6) stanno sempre sopra le righe d'elenco (100 + rientro)
  const stack: { rank: number; node: Node }[] = [];
  let count = 0;
  for (const raw of source.split(/\r\n|\r|\n/)) {
    if (!raw.trim() || /^\s*(```|~~~|([-*_])(\s*\2){2,}\s*$)/.test(raw)) continue;
    const heading = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/.exec(raw);
    let rank: number;
    let content: string;
    if (heading) {
      rank = heading[1].length;
      content = heading[2];
    } else {
      const indent = /^[ \t]*/.exec(raw)![0].replace(/\t/g, '    ').length;
      rank = 100 + indent;
      content = raw.trim().replace(/^([-*+•]|\d{1,3}[.)])(\s+|$)/, '');
    }
    const label = [...inline(content)].slice(0, LIMITS.label).join('');
    if (!label) continue;
    if (++count > LIMITS.nodes) throw new MindError('many');
    while (stack.length && stack[stack.length - 1].rank >= rank) stack.pop();
    if (stack.length >= LIMITS.depth) throw new MindError('deep');
    const node: Node = { id: '', label, children: [] };
    (stack.length ? stack[stack.length - 1].node : top).children.push(node);
    stack.push({ rank, node });
  }
  if (!count) return null;
  const root = top.children.length === 1 ? top.children[0] : top;
  const number = (n: Node, id: string): void => {
    n.id = id;
    n.children.forEach((c, i) => number(c, id ? `${id}.${i}` : String(i)));
  };
  number(root, '');
  return root;
}

export function countNodes(n: Node): number {
  return 1 + n.children.reduce((s, c) => s + countNodes(c), 0);
}

export function toMarkdown(root: Node): string {
  const lines = [`# ${root.label}`, ''];
  const walk = (n: Node, depth: number): void => {
    lines.push(`${'  '.repeat(depth)}- ${n.label}`);
    n.children.forEach((c) => walk(c, depth + 1));
  };
  root.children.forEach((c) => walk(c, 0));
  return lines.join('\n') + '\n';
}

export function toOpml(root: Node): string {
  const walk = (n: Node, pad: string): string =>
    n.children.length
      ? `${pad}<outline text="${escapeXml(n.label)}">\n${n.children.map((c) => walk(c, pad + '  ')).join('')}${pad}</outline>\n`
      : `${pad}<outline text="${escapeXml(n.label)}"/>\n`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head>\n    <title>${escapeXml(root.label)}</title>\n  </head>\n  <body>\n` +
    walk(root, '    ') +
    '  </body>\n</opml>\n'
  );
}

/** Da OPML all'elenco rientrato della casella di testo (usa DOMParser: solo nel browser). */
export function opmlToOutline(xml: string): string {
  if (xml.length > LIMITS.file) throw new MindError('size');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const body = doc.querySelector('opml > body');
  if (!body || doc.getElementsByTagName('parsererror').length) throw new MindError('opml');
  const lines: string[] = [];
  const walk = (el: Element, depth: number): void => {
    for (const child of Array.from(el.children)) {
      if (child.tagName !== 'outline') continue;
      if (depth >= LIMITS.depth) throw new MindError('deep');
      const label = (child.getAttribute('text') || child.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
      if (lines.length >= LIMITS.nodes) throw new MindError('many');
      if (label) lines.push(`${'  '.repeat(depth)}- ${label}`);
      walk(child, label ? depth + 1 : depth);
    }
  };
  walk(body, 0);
  if (!lines.length) throw new MindError('opml');
  return lines.join('\n');
}

// ---------------------------------------------------------------- disposizione e disegno

export type Sides = 'right' | 'both';

/** Colori dei rami: tutti con contrasto di almeno 4,5:1 sul bianco. */
export const BRANCH_COLORS = ['#0b5cad', '#a04000', '#00695c', '#7b1fa2', '#b71c1c', '#2e6b1f', '#6d4c41', '#455a64'];
const INK = '#111111';

export interface Placed {
  id: string;
  lines: string[];
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  /** 1 = a destra della radice, -1 = a sinistra, 0 = la radice. */
  side: -1 | 0 | 1;
  children: number;
  hidden: number;
}
export interface Map2d {
  nodes: Placed[];
  links: { d: string; color: string }[];
  width: number;
  height: number;
}

const CHAR = 7.8;
const LINE = 17;
const GAP_X = 46;
const GAP_Y = 10;
const PAD = 16;

export function layout(root: Node, sides: Sides, collapsed: ReadonlySet<string>, colors: boolean): Map2d {
  const size = new Map<Node, { lines: string[]; width: number; height: number }>();
  const shown = (n: Node): Node[] => (collapsed.has(n.id) ? [] : n.children);
  const span = new Map<Node, number>();
  const measure = (n: Node): number => {
    const lines = wrap(n.label, 24, 99);
    const hidden = collapsed.has(n.id) && n.children.length;
    const width = Math.ceil(Math.max(...lines.map((l) => [...l].length)) * CHAR) + 20 + (hidden ? 34 : 0);
    const height = lines.length * LINE + 12;
    size.set(n, { lines, width, height });
    const kids = shown(n);
    const total = kids.reduce((s, c) => s + measure(c), 0) + GAP_Y * Math.max(0, kids.length - 1);
    const value = Math.max(height, total);
    span.set(n, value);
    return value;
  };
  measure(root);

  const children = shown(root);
  const stacked = (list: Node[]): number => list.reduce((s, c) => s + span.get(c)!, 0) + GAP_Y * Math.max(0, list.length - 1);
  let split = children.length;
  if (sides === 'both' && children.length > 1) {
    // i primi rami a destra, gli altri a sinistra, con altezze il più possibile vicine
    let best = Infinity;
    for (let i = 1; i < children.length; i++) {
      const height = Math.max(stacked(children.slice(0, i)), stacked(children.slice(i)));
      if (height < best) [best, split] = [height, i];
    }
  }
  const groups: [Node[], 1 | -1][] = [
    [children.slice(0, split), 1],
    [children.slice(split), -1],
  ];
  const total = Math.max(size.get(root)!.height, ...groups.map(([g]) => stacked(g)));

  const nodes: Placed[] = [];
  const links: Map2d['links'] = [];
  const rootSize = size.get(root)!;
  const rootBox: Placed = {
    id: root.id,
    lines: rootSize.lines,
    x: 0,
    y: total / 2 - rootSize.height / 2,
    width: rootSize.width,
    height: rootSize.height,
    color: INK,
    side: 0,
    children: root.children.length,
    hidden: collapsed.has(root.id) ? countNodes(root) - 1 : 0,
  };
  nodes.push(rootBox);

  for (const [group, side] of groups) {
    // una colonna per livello, larga quanto il nodo più largo: nodi di livelli diversi non si toccano
    const widths: number[] = [];
    const scan = (n: Node, depth: number): void => {
      widths[depth] = Math.max(widths[depth] ?? 0, size.get(n)!.width);
      shown(n).forEach((c) => scan(c, depth + 1));
    };
    group.forEach((n) => scan(n, 0));
    const place = (n: Node, parent: Placed, depth: number, top: number, color: string): void => {
      const s = size.get(n)!;
      const offset = widths.slice(0, depth).reduce((a, w) => a + w + GAP_X, 0) + GAP_X;
      const box: Placed = {
        id: n.id,
        lines: s.lines,
        x: side > 0 ? rootBox.width + offset : -offset - s.width,
        y: top + (span.get(n)! - s.height) / 2,
        width: s.width,
        height: s.height,
        color,
        side,
        children: n.children.length,
        hidden: collapsed.has(n.id) ? countNodes(n) - 1 : 0,
      };
      nodes.push(box);
      const from = side > 0 ? parent.x + parent.width : parent.x;
      const to = side > 0 ? box.x : box.x + box.width;
      const y1 = parent.y + parent.height / 2;
      const y2 = box.y + box.height / 2;
      const middle = (from + to) / 2;
      links.push({ d: `M${from} ${y1}C${middle} ${y1} ${middle} ${y2} ${to} ${y2}`, color });
      let y = top + (span.get(n)! - stacked(shown(n))) / 2;
      for (const c of shown(n)) {
        place(c, box, depth + 1, y, color);
        y += span.get(c)! + GAP_Y;
      }
    };
    let y = (total - stacked(group)) / 2;
    for (const n of group) {
      const branch = root.children.indexOf(n);
      place(n, rootBox, 0, y, colors ? BRANCH_COLORS[branch % BRANCH_COLORS.length] : '#333333');
      y += span.get(n)! + GAP_Y;
    }
  }

  // tutto in coordinate positive
  const dx = PAD - Math.min(...nodes.map((n) => n.x));
  const shift = (d: string): string => d.replace(/([MC ])(-?[\d.]+) (-?[\d.]+)/g, (_, p: string, x: string, y: string) => `${p}${+x + dx} ${+y + PAD}`);
  for (const n of nodes) {
    n.x += dx;
    n.y += PAD;
  }
  return {
    nodes,
    links: links.map((l) => ({ ...l, d: shift(l.d) })),
    width: Math.ceil(Math.max(...nodes.map((n) => n.x + n.width)) + PAD),
    height: Math.ceil(total + PAD * 2),
  };
}

export function mapSvg(m: Map2d): string {
  const links = m.links.map((l) => `<path d="${l.d}" fill="none" stroke="${l.color}" stroke-width="2"/>`).join('');
  const nodes = m.nodes
    .map((n) => {
      const root = n.side === 0;
      const textWidth = n.width - (n.hidden ? 34 : 0);
      const cx = n.x + textWidth / 2;
      const text = n.lines
        .map((l, i) => `<text x="${cx}" y="${n.y + 18 + i * LINE}" text-anchor="middle"${root ? ' fill="#ffffff" font-weight="bold"' : ''}>${escapeXml(l)}</text>`)
        .join('');
      const badge = n.hidden
        ? `<rect x="${n.x + n.width - 34}" y="${n.y + n.height / 2 - 9}" width="28" height="18" rx="9" fill="#ffffff" stroke="${n.color}"/>` +
          `<text x="${n.x + n.width - 20}" y="${n.y + n.height / 2 + 4}" text-anchor="middle" font-size="10">+${n.hidden}</text>`
        : '';
      return `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="8" fill="${root ? INK : '#ffffff'}" stroke="${n.color}" stroke-width="2"/>${text}${badge}`;
    })
    .join('');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${m.width}" height="${m.height}" viewBox="0 0 ${m.width} ${m.height}" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="13" fill="${INK}">` +
    `<rect width="${m.width}" height="${m.height}" fill="#ffffff"/>${links}${nodes}</svg>`
  );
}
