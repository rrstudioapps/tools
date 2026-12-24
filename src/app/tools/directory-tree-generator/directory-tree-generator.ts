// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Albero ASCII di cartelle da un elenco di percorsi o da testo rientrato (anche un albero già disegnato).

export const INPUT_MODES = ['auto', 'paths', 'indent'] as const;
export const STYLES = ['unicode', 'ascii', 'bold', 'spaces', 'markdown'] as const;
export const SORTS = ['dirs', 'name', 'input'] as const;
export const MARKERS = ['#', '//', '<-'] as const;
export const MAX_INPUT_CHARS = 1_000_000;
export const MAX_ENTRIES = 20_000;
export const MAX_TREE_DEPTH = 64;
export const MAX_COMMENT_COLUMN = 80;

export type InputMode = (typeof INPUT_MODES)[number];
export type Style = (typeof STYLES)[number];

export interface TreeOptions {
  mode: InputMode;
  style: Style;
  sort: (typeof SORTS)[number];
  marker: (typeof MARKERS)[number];
  slash: boolean;
  dirsOnly: boolean;
  summary: boolean;
  /** 0: nessun limite. */
  depth: number;
  /** Nome della radice; vuoto: l'unica voce di primo livello, altrimenti «.». */
  root: string;
  /** Nomi da saltare separati da virgole; `*` vale qualsiasi sequenza. */
  ignore: string;
}

export const DEFAULT_OPTIONS: TreeOptions = {
  mode: 'auto', style: 'unicode', sort: 'dirs', marker: '#', slash: true, dirsOnly: false, summary: false, depth: 0, root: '',
  ignore: 'node_modules, .git, .DS_Store',
};

export interface TreeNode {
  name: string;
  dir: boolean;
  comment: string;
  children: Map<string, TreeNode>;
}

export interface ParsedTree {
  root: TreeNode;
  /** Voci oltre i limiti (quantità o profondità), non incluse. */
  dropped: number;
}

export interface Tree {
  text: string;
  dirs: number;
  files: number;
  dropped: number;
}

const node = (name: string): TreeNode => ({ name, dir: false, comment: '', children: new Map() });

/** Rami di un albero già disegnato, rientri e puntini elenco che precedono il nome. */
const PREFIX = /^(?:(?:\|--|`--|\+--|\\--)[ \u00a0]?|[├└┣┗][─━]*[ \u00a0]?|[ \t\u00a0│┃]|\|(?=[ \t\u00a0])|[-*+•][ \t](?=\s*\S))*/;
const SUMMARY = /^\d+ (director(y|ies)|cartell[ae])(, \d+ files?)?$/;

/** Separa il commento: un «#» preceduto e seguito da spazio («C #1.txt» resta un nome). */
function splitComment(line: string): [string, string] {
  const m = /[ \t]#(?:[ \t]+|$)/.exec(line);
  return m ? [line.slice(0, m.index).trimEnd(), line.slice(m.index + m[0].length).trim()] : [line.trimEnd(), ''];
}

export function detectMode(text: string): 'paths' | 'indent' {
  return text.split('\n').some((line) => line.trim() && PREFIX.exec(line)![0] !== '') ? 'indent' : 'paths';
}

const segments = (path: string, slashOnly: boolean): string[] =>
  (slashOnly ? path : path.replace(/\\/g, '/'))
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s !== '' && s !== '.' && s !== '..');

/** Costruisce l'albero unendo le voci con lo stesso nome nella stessa cartella. */
export function parseTree(text: string, mode: InputMode, ignore = ''): ParsedTree {
  const source = text.slice(0, MAX_INPUT_CHARS).replace(/\r\n?/g, '\n');
  const kind = mode === 'auto' ? detectMode(source) : mode;
  const skip = ignorePatterns(ignore);
  const root = node('');
  root.dir = true;
  let count = 0;
  let dropped = 0;

  /** Aggiunge il percorso sotto `parent`; null se ignorato o oltre i limiti. */
  const add = (parent: TreeNode, depth: number, parts: string[], isDir: boolean, comment: string): TreeNode | null => {
    if (parts.some((p) => skip.some((re) => re.test(p)))) return null;
    if (depth + parts.length > MAX_TREE_DEPTH) {
      dropped++;
      return null;
    }
    let current = parent;
    for (const part of parts) {
      let child = current.children.get(part);
      if (!child) {
        if (count >= MAX_ENTRIES) {
          dropped++;
          return null;
        }
        count++;
        child = node(part);
        current.children.set(part, child);
      }
      current.dir = true;
      current = child;
    }
    if (isDir) current.dir = true;
    if (comment) current.comment = comment;
    return current;
  };

  // nel testo rientrato: pila delle cartelle aperte, con la colonna di ciascuna
  const stack: { column: number; node: TreeNode | null; depth: number }[] = [{ column: -1, node: root, depth: 0 }];
  for (const line of source.split('\n')) {
    const prefix = kind === 'indent' ? PREFIX.exec(line)![0] : '';
    const [name, comment] = splitComment(line.slice(prefix.length));
    const trimmed = name.trim();
    if (!trimmed || SUMMARY.test(trimmed)) continue;
    const isDir = /[/\\]$/.test(trimmed);
    if (kind === 'paths') {
      const parts = segments(trimmed, false);
      if (parts.length) add(root, 0, parts, isDir, comment);
      continue;
    }
    const column = prefix.replace(/\t/g, '    ').length;
    while (stack[stack.length - 1].column >= column) stack.pop();
    const parent = stack[stack.length - 1];
    const parts = segments(trimmed, true);
    // «.» in cima (uscita di `tree`) è la radice stessa
    if (!parts.length) {
      stack.push({ column, node: parent.node, depth: parent.depth });
      continue;
    }
    // sotto una cartella ignorata si ignora tutto
    const added = parent.node ? add(parent.node, parent.depth, parts, isDir, comment) : null;
    stack.push({ column, node: added, depth: parent.depth + parts.length });
  }
  return { root, dropped };
}

function ignorePatterns(ignore: string): RegExp[] {
  return ignore
    .split(',')
    .map((p) => p.trim().replace(/\/+$/, ''))
    .filter(Boolean)
    .slice(0, 50)
    .map((p) => new RegExp('^' + p.replace(/\*+/g, '*').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'));
}

/** Larghezza in colonne di un carattere a spaziatura fissa: ideogrammi ed emoji valgono due. */
export function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    if (/[\p{Mn}\p{Me}\u200b-\u200f\ufe00-\ufe0f]/u.test(ch)) continue;
    width += /[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60\uffe0-\uffe6\p{Emoji_Presentation}]/u.test(ch) ? 2 : 1;
  }
  return width;
}

interface Glyphs {
  branch: string;
  last: string;
  pipe: string;
  gap: string;
}

const GLYPHS: Record<Style, Glyphs> = {
  unicode: { branch: '├── ', last: '└── ', pipe: '│   ', gap: '    ' },
  ascii: { branch: '|-- ', last: '`-- ', pipe: '|   ', gap: '    ' },
  bold: { branch: '┣━━ ', last: '┗━━ ', pipe: '┃   ', gap: '    ' },
  spaces: { branch: '  ', last: '  ', pipe: '  ', gap: '  ' },
  markdown: { branch: '- ', last: '- ', pipe: '  ', gap: '  ' },
};

export function renderTree(parsed: ParsedTree, options: TreeOptions): Tree {
  const { root, dropped } = parsed;
  const glyphs = GLYPHS[options.style];
  const rows: { left: string; comment: string }[] = [];
  let dirs = 0;
  let files = 0;

  const visible = (n: TreeNode): TreeNode[] => {
    const list = [...n.children.values()].filter((c) => !options.dirsOnly || c.dir);
    if (options.sort === 'input') return list;
    return list.sort((a, b) => (options.sort === 'dirs' ? Number(b.dir) - Number(a.dir) : 0) || a.name.localeCompare(b.name, 'en', { numeric: true }));
  };
  const label = (n: TreeNode, name = n.name): string => (options.slash && n.dir && !name.endsWith('/') ? `${name}/` : name);

  const walk = (n: TreeNode, prefix: string, depth: number): void => {
    const list = visible(n);
    list.forEach((child, i) => {
      const last = i === list.length - 1;
      if (child.dir) dirs++;
      else files++;
      rows.push({ left: prefix + (last ? glyphs.last : glyphs.branch) + label(child), comment: child.comment });
      if (!options.depth || depth < options.depth) walk(child, prefix + (last ? glyphs.gap : glyphs.pipe), depth + 1);
    });
  };

  if (root.children.size) {
    const top = [...root.children.values()];
    const custom = options.root.trim();
    const only = !custom && top.length === 1 && top[0].dir ? top[0] : null;
    const base = only ?? root;
    const name = custom || only?.name || '.';
    rows.push({ left: (options.style === 'markdown' ? '- ' : '') + (name === '.' ? name : label(base, name)), comment: base.comment });
    // in Markdown e a soli spazi le voci stanno rientrate sotto la radice
    walk(base, options.style === 'markdown' || options.style === 'spaces' ? '  ' : '', 1);
  }

  // oltre questa colonna il commento segue il nome: un nome lunghissimo non deve allargare tutte le righe
  const width = Math.min(MAX_COMMENT_COLUMN, rows.reduce((max, r) => (r.comment ? Math.max(max, displayWidth(r.left)) : max), 0));
  const lines = rows.map((r) => (r.comment ? `${r.left}${' '.repeat(Math.max(0, width - displayWidth(r.left)) + 2)}${options.marker} ${r.comment}` : r.left));
  return { text: lines.length ? lines.join('\n') + '\n' : '', dirs, files, dropped };
}

/** Elenco da una cartella scelta: senza i nomi esclusi (così `node_modules` non riempie il riquadro), in ordine. */
export function folderPaths(paths: readonly string[], ignore: string): { text: string; dropped: number } {
  const skip = ignorePatterns(ignore);
  const kept = paths.filter((path) => !path.split('/').some((part) => skip.some((re) => re.test(part)))).sort();
  const lines: string[] = [];
  let size = 0;
  for (const path of kept) {
    const line = path.replace(/[\r\n]+/g, ' ');
    size += line.length + 1;
    if (lines.length >= MAX_ENTRIES || size > MAX_INPUT_CHARS) break;
    lines.push(line);
  }
  return { text: lines.join('\n'), dropped: kept.length - lines.length };
}
