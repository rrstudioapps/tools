// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Da HTML a Markdown GFM. Si usa solo DOMParser (documento inerte: niente script eseguiti né risorse caricate),
// quindi questa funzione va chiamata solo nel browser.

export const HEADING_STYLES = ['atx', 'setext'] as const;
export const BULLETS = ['-', '*', '+'] as const;
export const EMPHASIS = ['*', '_'] as const;
export const FENCES = ['```', '~~~'] as const;
export const LINK_STYLES = ['inline', 'reference'] as const;
export const IMAGE_MODES = ['keep', 'alt', 'remove'] as const;

export interface MarkdownOptions {
  headings: (typeof HEADING_STYLES)[number];
  bullet: (typeof BULLETS)[number];
  emphasis: (typeof EMPHASIS)[number];
  fence: (typeof FENCES)[number];
  links: (typeof LINK_STYLES)[number];
  images: (typeof IMAGE_MODES)[number];
}

export const DEFAULT_OPTIONS: MarkdownOptions = { headings: 'atx', bullet: '-', emphasis: '*', fence: '```', links: 'inline', images: 'keep' };

export interface Conversion {
  markdown: string;
  /** Immagini incorporate (data:) o locali (file:) di cui resta solo il testo alternativo. */
  skippedImages: number;
}

export const MAX_INPUT_CHARS = 2_000_000;
const MAX_DEPTH = 200;
const MAX_SPAN = 100;

/** Marcatore interno per l'a capo forzato (<br>). */
const BR = '\u0000';

const SKIP = new Set([
  'script', 'style', 'noscript', 'template', 'head', 'meta', 'link', 'title', 'base', 'svg', 'math', 'iframe', 'object', 'embed',
  'canvas', 'audio', 'video', 'select', 'textarea', 'input', 'o:p', 'xml',
]);
const BLOCK = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'caption', 'center', 'dd', 'details', 'dialog', 'dir', 'div', 'dl', 'dt', 'fieldset',
  'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'html', 'li', 'main', 'menu', 'nav', 'ol',
  'p', 'pre', 'section', 'summary', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul', 'xmp', 'listing',
]);

interface Marks {
  link?: { href: string; title: string };
  strong?: boolean;
  em?: boolean;
  del?: boolean;
}
type MarkName = keyof Marks;
const MARK_ORDER: readonly MarkName[] = ['link', 'strong', 'em', 'del'];

/** Un tratto di testo in linea con le sue formattazioni. */
interface Run extends Marks {
  kind: 'text' | 'code' | 'raw' | 'br';
  value: string;
}

interface Context {
  options: MarkdownOptions;
  refs: Map<string, number>;
  skipped: number;
}

interface WordItem {
  level: number;
  ordered: boolean;
  start: number;
  text: string;
}

const tag = (el: Element): string => el.tagName.toLowerCase();
const styleOf = (el: Element): string => (el.getAttribute('style') ?? '').toLowerCase();

function hidden(el: Element): boolean {
  return el.hasAttribute('hidden') || /(^|;)\s*display\s*:\s*none/.test(styleOf(el)) || /mso-list\s*:\s*ignore/.test(styleOf(el));
}

function skipped(el: Element): boolean {
  return SKIP.has(tag(el)) || hidden(el);
}

function containsBlock(el: Element): boolean {
  return Array.from(el.querySelectorAll('*')).some((c) => BLOCK.has(tag(c)));
}

/** Formattazioni date dal tag e dallo stile (Word e Google Docs usano quasi solo lo stile). */
function marksFor(el: Element, inherited: Marks): Marks {
  const name = tag(el);
  const style = styleOf(el);
  const m: Marks = { ...inherited };
  if (name === 'strong' || name === 'b') m.strong = true;
  if (name === 'em' || name === 'i') m.em = true;
  if (name === 'del' || name === 's' || name === 'strike') m.del = true;
  const weight = /font-weight\s*:\s*(bold(?:er)?|normal|lighter|\d{3})/.exec(style)?.[1];
  // Google Docs avvolge tutto il documento in un <b style="font-weight:normal">
  if (weight) m.strong = weight.startsWith('bold') || Number(weight) >= 600 ? true : inherited.strong;
  if (/font-style\s*:\s*italic/.test(style)) m.em = true;
  else if (/font-style\s*:\s*normal/.test(style)) m.em = inherited.em;
  if (/text-decoration[a-z-]*\s*:[^;]*line-through/.test(style)) m.del = true;
  if (name === 'a') {
    const href = cleanUrl(el.getAttribute('href') ?? '');
    // vale anche per i link che racchiudono blocchi (le «schede» cliccabili)
    if (href) m.link = { href, title: el.getAttribute('title') ?? '' };
  }
  return m;
}

const isMonospace = (el: Element): boolean => /font-family\s*:[^;]*(courier|consolas|monospace|menlo|monaco|source code|roboto mono)/.test(styleOf(el));

/** Indirizzo da usare in un link o un'immagine; '' se non va riportato. */
export function cleanUrl(raw: string): string {
  let url = raw.trim().replace(/[\u0000-\u001f]/g, '');
  // Google Docs sostituisce i link con un reindirizzamento
  const google = /^https?:\/\/www\.google\.com\/url\?(.*)$/i.exec(url);
  if (google) url = new URLSearchParams(google[1]).get('q') ?? url;
  if (/^(javascript|vbscript|data|file):/i.test(url)) return '';
  return url.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/</g, '%3C').replace(/>/g, '%3E');
}

/** Protegge i caratteri che in Markdown avrebbero un significato. */
export function escapeText(text: string): string {
  return text
    .replace(/[\\`*[\]~]/g, '\\$&')
    .replace(/_/g, (m, at: number, s: string) => (/[\p{L}\p{N}]/u.test(s[at - 1] ?? '') && /[\p{L}\p{N}]/u.test(s[at + 1] ?? '') ? m : '\\_'))
    .replace(/<(?=[A-Za-z/!?])/g, '\\<')
    .replace(/&(?=#?\w+;)/g, '\\&');
}

/** Protegge ciò che a inizio riga aprirebbe un titolo, una citazione, un elenco o una riga. */
function escapeLineStart(line: string): string {
  return line
    .replace(/^(#{1,6})(?=\s|$)/, '\\$1')
    .replace(/^>/, '\\>')
    .replace(/^([+-])(?=\s|$)/, '\\$1')
    .replace(/^(-{2,}|={1,})(?=\s*$)/, '\\$1')
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');
}

function inlineRuns(node: Node, marks: Marks, ctx: Context, out: Run[], depth: number): void {
  if (node.nodeType === 3) {
    // gli spazi HTML si riducono a uno; lo spazio unificatore diventa uno spazio normale
    const value = (node.textContent ?? '').replace(/[ \t\r\n\f]+/g, ' ').replace(/\u00a0/g, ' ').replace(/[\u0000\u200b\ufeff]/g, '');
    if (value) out.push({ ...marks, kind: 'text', value });
    return;
  }
  if (node.nodeType !== 1) return;
  const el = node as Element;
  const name = tag(el);
  if (name === 'br') {
    out.push({ ...marks, kind: 'br', value: BR });
    return;
  }
  if (name === 'img') {
    imageRun(el, marks, ctx, out);
    return;
  }
  if (skipped(el)) return;
  if (depth > MAX_DEPTH) {
    out.push({ ...marks, kind: 'text', value: el.textContent ?? '' });
    return;
  }
  if (name === 'code' || name === 'kbd' || name === 'samp' || name === 'tt' || isMonospace(el)) {
    const value = (el.textContent ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\u00a0/g, ' ');
    if (value) out.push({ ...marksFor(el, marks), kind: 'code', value });
    return;
  }
  const next = marksFor(el, marks);
  const block = BLOCK.has(name);
  if (block) out.push({ ...marks, kind: 'text', value: ' ' });
  for (const child of Array.from(el.childNodes)) inlineRuns(child, next, ctx, out, depth + 1);
  if (block) out.push({ ...marks, kind: 'text', value: ' ' });
}

function imageRun(el: Element, marks: Marks, ctx: Context, out: Run[]): void {
  if (ctx.options.images === 'remove' || hidden(el)) return;
  const alt = (el.getAttribute('alt') ?? '').replace(/\s+/g, ' ').trim();
  const raw = (el.getAttribute('src') ?? '').trim();
  const src = ctx.options.images === 'keep' ? cleanUrl(raw) : '';
  if (ctx.options.images === 'keep' && !src) {
    if (/^(data|file):/i.test(raw)) ctx.skipped++;
  }
  if (!src) {
    if (alt) out.push({ ...marks, kind: 'text', value: alt });
    return;
  }
  const title = el.getAttribute('title') ?? '';
  out.push({ ...marks, kind: 'raw', value: `![${escapeText(alt)}](${src}${titlePart(title)})` });
}

const titlePart = (title: string): string => (title ? ` "${title.replace(/\s+/g, ' ').replace(/[\\"]/g, '\\$&')}"` : '');

const sameMark = (a: Run, b: Run, mark: MarkName): boolean =>
  mark === 'link' ? !!a.link && a.link.href === b.link?.href && a.link.title === b.link?.title : !!a[mark] && !!b[mark];

function codeSpan(value: string): string {
  const longest = (value.match(/`+/g) ?? []).reduce((max, t) => Math.max(max, t.length), 0);
  const fence = '`'.repeat(longest + 1);
  const pad = value.startsWith('`') || value.endsWith('`') || (/^ .*\S.* $/.test(value)) ? ' ' : '';
  return fence + pad + value + pad + fence;
}

const leaf = (run: Run): string => (run.kind === 'text' ? escapeText(run.value) : run.kind === 'code' ? codeSpan(run.value) : run.value);

const ALNUM = /[\p{L}\p{N}]/u;

/** Unisce i tratti vicini con la stessa formattazione, così non nascono sequenze come `**a****b**`. */
function renderRuns(runs: Run[], done: ReadonlySet<MarkName>, ctx: Context): string {
  let out = '';
  for (let i = 0; i < runs.length; ) {
    // tra le formattazioni non ancora aperte sceglie quella che copre più tratti consecutivi
    let best: MarkName | null = null;
    let end = i + 1;
    for (const mark of MARK_ORDER) {
      if (done.has(mark) || !sameMark(runs[i], runs[i], mark)) continue;
      let j = i + 1;
      while (j < runs.length && sameMark(runs[i], runs[j], mark)) j++;
      if (best === null || j > end) [best, end] = [mark, j];
    }
    if (best === null) {
      // tratti di solo testo vicini si uniscono prima dell'escape
      let text = runs[i].value;
      if (runs[i].kind === 'text' || runs[i].kind === 'code') {
        while (end < runs.length && runs[end].kind === runs[i].kind && MARK_ORDER.every((m) => done.has(m) || !sameMark(runs[end], runs[end], m))) {
          text += runs[end++].value;
        }
      }
      out += leaf({ ...runs[i], value: text });
    } else {
      const inner = renderRuns(runs.slice(i, end), new Set([...done, best]), ctx);
      const nextChar = runs[end]?.value[0] ?? '';
      out += wrap(inner, best, runs[i], out.slice(-1), nextChar, ctx);
    }
    i = end;
  }
  return out;
}

function wrap(inner: string, mark: MarkName, run: Run, before: string, after: string, ctx: Context): string {
  // gli spazi e gli a capo ai bordi vanno fuori dai delimitatori, altrimenti il Markdown non li riconosce
  const [, lead, body, trail] = /^([ \u0000]*)([\s\S]*?)([ \u0000]*)$/.exec(inner)!;
  if (!body) return inner;
  if (mark === 'link') return lead + linkMarkdown(body, run.link!, ctx) + trail;
  let open = mark === 'strong' ? '**' : mark === 'del' ? '~~' : ctx.options.emphasis;
  if (ctx.options.emphasis === '_' && mark !== 'del') {
    // con «_» l'enfasi in mezzo a una parola non funziona: lì si usa l'asterisco
    const intraword = (!lead && ALNUM.test(before)) || (!trail && ALNUM.test(after));
    open = intraword ? (mark === 'strong' ? '**' : '*') : mark === 'strong' ? '__' : '_';
  }
  let core = body;
  let head = '';
  let tail = '';
  // «**Nota:**testo» non chiude il grassetto: la punteggiatura al bordo esce dai delimitatori
  if (!trail && ALNUM.test(after)) {
    const p = /[.,:;!?]+$/.exec(core);
    if (p && p[0].length < core.length) [core, tail] = [core.slice(0, -p[0].length), p[0]];
  }
  if (!lead && ALNUM.test(before)) {
    const p = /^[.,:;!?]+/.exec(core);
    if (p && p[0].length < core.length) [core, head] = [core.slice(p[0].length), p[0]];
  }
  return lead + head + open + core + open + tail + trail;
}

function linkMarkdown(text: string, link: { href: string; title: string }, ctx: Context): string {
  if (!link.title && text === escapeText(link.href) && /^(https?|mailto):/i.test(link.href)) return `<${link.href}>`;
  const target = link.href + titlePart(link.title);
  if (ctx.options.links === 'inline') return `[${text}](${target})`;
  let n = ctx.refs.get(target);
  if (n === undefined) {
    n = ctx.refs.size + 1;
    ctx.refs.set(target, n);
  }
  return `[${text}][${n}]`;
}

/** Contenuto in linea di una serie di nodi: stringa con BR al posto degli a capo forzati. */
function inlineText(nodes: readonly Node[], ctx: Context, depth: number, marks: Marks = {}): string {
  const runs: Run[] = [];
  for (const node of nodes) inlineRuns(node, marks, ctx, runs, depth);
  return renderRuns(runs, new Set(), ctx)
    .replace(/ {2,}/g, ' ')
    .replace(/ *\u0000 */g, BR)
    .replace(/^[ \u0000]+|[ \u0000]+$/g, '');
}

const paragraph = (text: string): string => text.split(BR).map(escapeLineStart).join('\\\n');
const oneLine = (text: string): string => text.replace(/\u0000/g, ' ').replace(/ {2,}/g, ' ');

/** Elenchi di Word: paragrafi con «mso-list:l0 level2» e il simbolo in uno span da ignorare. */
function wordItem(el: Element, ctx: Context, depth: number): WordItem | null {
  const level = /mso-list\s*:[^;]*level(\d+)/.exec(styleOf(el));
  if (!level) return null;
  const marker = Array.from(el.querySelectorAll('[style]')).find((c) => /mso-list\s*:\s*ignore/.test(styleOf(c)));
  const symbol = (marker?.textContent ?? '').trim();
  const number = /^\(?(\d+|[a-z]|[ivx]+)[.)]/i.exec(symbol);
  return {
    level: Math.min(Number(level[1]), 9),
    ordered: !!number,
    start: number && /^\d+$/.test(number[1]) ? Number(number[1]) : 1,
    text: oneLine(inlineText(Array.from(el.childNodes), ctx, depth)),
  };
}

function wordList(items: readonly WordItem[], ctx: Context): string {
  const lines: string[] = [];
  const widths: number[] = [];
  const counters: number[] = [];
  const base = items.reduce((min, i) => Math.min(min, i.level), 9);
  for (const item of items) {
    const level = Math.min(item.level - base, widths.length);
    widths.length = level;
    counters.length = level + 1;
    counters[level] = counters[level] === undefined ? item.start : counters[level] + 1;
    const marker = item.ordered ? `${counters[level]}. ` : `${ctx.options.bullet} `;
    const indent = ' '.repeat(widths.reduce((a, b) => a + b, 0));
    lines.push(indent + marker + escapeLineStart(item.text));
    widths.push(marker.length);
  }
  return lines.join('\n');
}

/** Blocchi Markdown di una serie di nodi: i nodi in linea vicini formano un paragrafo. */
function blocks(nodes: readonly Node[], ctx: Context, depth: number, marks: Marks = {}): string[] {
  const out: string[] = [];
  let pending: Node[] = [];
  let word: WordItem[] = [];
  const flushInline = () => {
    if (!pending.length) return;
    const text = inlineText(pending, ctx, depth, marks);
    pending = [];
    if (text) {
      flushWord();
      out.push(paragraph(text));
    }
  };
  const flushWord = () => {
    if (word.length) out.push(wordList(word, ctx));
    word = [];
  };
  for (const node of nodes) {
    if (node.nodeType !== 1) {
      if (node.nodeType === 3) pending.push(node);
      continue;
    }
    const el = node as Element;
    if (skipped(el)) continue;
    const name = tag(el);
    if (!BLOCK.has(name) && !containsBlock(el)) {
      pending.push(el);
      continue;
    }
    flushInline();
    const item = name === 'p' ? wordItem(el, ctx, depth) : null;
    if (item) {
      word.push(item);
      continue;
    }
    const produced = block(el, ctx, depth + 1, marks);
    if (produced.length) {
      flushWord();
      out.push(...produced);
    }
  }
  flushInline();
  flushWord();
  return out;
}

function block(el: Element, ctx: Context, depth: number, marks: Marks): string[] {
  const name = tag(el);
  if (depth > MAX_DEPTH) {
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    return text ? [paragraph(escapeText(text))] : [];
  }
  const children = Array.from(el.childNodes);
  const heading = /^h([1-6])$/.exec(name);
  if (heading) {
    const level = Number(heading[1]);
    // il grassetto dei titoli è già nel titolo
    const text = oneLine(inlineText(children, ctx, depth)).replace(/^\*\*((?:(?!\*\*).)+)\*\*$/, '$1');
    if (!text) return [];
    if (ctx.options.headings === 'setext' && level <= 2) {
      return [`${escapeLineStart(text)}\n${(level === 1 ? '=' : '-').repeat(Math.max(3, Math.min(text.length, 60)))}`];
    }
    return [`${'#'.repeat(level)} ${text.replace(/#+$/, (h) => '\\' + h)}`];
  }
  switch (name) {
    case 'hr':
      return ['---'];
    case 'pre':
    case 'xmp':
    case 'listing':
      return codeBlock(el, ctx);
    case 'blockquote': {
      const inner = blocks(children, ctx, depth, marks).join('\n\n');
      return inner ? [inner.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n')] : [];
    }
    case 'ul':
    case 'ol':
    case 'menu':
    case 'dir':
      return list(el, ctx, depth);
    case 'table':
      return table(el, ctx, depth);
    case 'dt': {
      const text = oneLine(inlineText(children, ctx, depth, { strong: true }));
      return text ? [text] : [];
    }
    default:
      return blocks(children, ctx, depth, marksFor(el, marks));
  }
}

function codeBlock(el: Element, ctx: Context): string[] {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  // alcuni editor mettono ogni riga in un <div>
  clone.querySelectorAll('div, p, li').forEach((d) => {
    if (!(d.textContent ?? '').endsWith('\n')) d.append('\n');
  });
  const code = (clone.textContent ?? '').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\n+$/, '');
  if (!code.trim()) return [];
  const sources = [el.querySelector('code'), el, el.parentElement];
  let lang = '';
  for (const s of sources) {
    const m = /(?:^|\s)(?:language-|lang-|highlight-source-|highlight-text-)([\w+#.-]+)/.exec(s?.getAttribute('class') ?? '');
    if (m) {
      lang = m[1];
      break;
    }
  }
  const char = ctx.options.fence[0];
  const inside = (code.match(new RegExp(`^ {0,3}${char}{3,}`, 'gm')) ?? []).map((s) => s.trim().length);
  const fence = char.repeat(inside.reduce((max, n) => Math.max(max, n + 1), 3));
  return [`${fence}${lang}\n${code}\n${fence}`];
}

function list(el: Element, ctx: Context, depth: number): string[] {
  const ordered = tag(el) === 'ol';
  const start = Number.parseInt(el.getAttribute('start') ?? '1', 10);
  let n = Number.isInteger(start) && start >= 0 ? start : 1;
  const items: string[] = [];
  let width = 2;
  let loose = false;
  for (const child of Array.from(el.children)) {
    if (skipped(child)) continue;
    const name = tag(child);
    // Google Docs mette l'elenco annidato accanto alle voci, non dentro
    if ((name === 'ul' || name === 'ol') && depth <= MAX_DEPTH) {
      const nested = list(child, ctx, depth + 1).join('\n');
      if (!nested) continue;
      const indented = indent(nested, width);
      if (items.length) items[items.length - 1] += '\n' + indented;
      else items.push(nested);
      continue;
    }
    const box = child.querySelector(':scope > input[type="checkbox"], :scope > p:first-child > input[type="checkbox"]');
    const parts = depth > MAX_DEPTH ? [escapeText(child.textContent ?? '')] : blocks(Array.from(child.childNodes), ctx, depth + 1);
    const paragraphs = Array.from(child.children).filter((c) => tag(c) === 'p').length;
    if (paragraphs > 1) loose = true;
    let body = '';
    parts.forEach((part, i) => {
      // un elenco annidato si attacca alla riga sopra senza riga vuota
      const isList = /^([-*+]|\d+\.) /.test(part);
      body += (i === 0 ? '' : isList && paragraphs <= 1 ? '\n' : '\n\n') + part;
    });
    if (box) body = `[${box.hasAttribute('checked') ? 'x' : ' '}] ${body}`;
    if (!body) continue;
    const marker = ordered ? `${n++}. ` : `${ctx.options.bullet} `;
    width = marker.length;
    items.push(marker + indent(body, width).slice(width));
  }
  return items.length ? [items.join(loose ? '\n\n' : '\n')] : [];
}

const indent = (text: string, width: number): string =>
  text
    .split('\n')
    .map((l) => (l ? ' '.repeat(width) + l : l))
    .join('\n');

function rowsOf(el: Element): Element[] {
  return Array.from(el.children).flatMap((c) => {
    const name = tag(c);
    if (name === 'tr') return [c];
    return name === 'thead' || name === 'tbody' || name === 'tfoot' ? Array.from(c.children).filter((r) => tag(r) === 'tr') : [];
  });
}

const spanOf = (cell: Element, attr: string): number => {
  const n = Number.parseInt(cell.getAttribute(attr) ?? '1', 10);
  return Number.isInteger(n) && n > 1 ? Math.min(n, MAX_SPAN) : 1;
};

function alignOf(cell: Element | undefined): string {
  if (!cell) return '---';
  const align = (cell.getAttribute('align') ?? /text-align\s*:\s*(left|center|right)/.exec(styleOf(cell))?.[1] ?? '').toLowerCase();
  return align === 'center' ? ':---:' : align === 'right' ? '---:' : align === 'left' ? ':---' : '---';
}

function table(el: Element, ctx: Context, depth: number): string[] {
  const caption = Array.from(el.children).find((c) => tag(c) === 'caption');
  const before = caption ? blocks(Array.from(caption.childNodes), ctx, depth) : [];
  const rows = rowsOf(el).filter((r) => !skipped(r));
  const cellsOf = (row: Element) => Array.from(row.children).filter((c) => (tag(c) === 'td' || tag(c) === 'th') && !skipped(c));
  // le tabelle di una sola cella o colonna servono a impaginare: si tiene solo il contenuto
  if (rows.every((r) => cellsOf(r).length <= 1 && cellsOf(r).every((c) => spanOf(c, 'colspan') === 1))) {
    return [...before, ...rows.flatMap((r) => cellsOf(r).flatMap((c) => blocks(Array.from(c.childNodes), ctx, depth)))];
  }
  const grid: string[][] = [];
  const aligns: (Element | undefined)[] = [];
  rows.forEach((row, y) => {
    grid[y] ??= [];
    let x = 0;
    for (const cell of cellsOf(row)) {
      while (grid[y][x] !== undefined) x++;
      const text = blocks(Array.from(cell.childNodes), ctx, depth)
        .join('\n')
        .replace(/\\\n/g, '\n')
        .replace(/\n+/g, '<br>')
        // il codice può già contenere «\|»: si protegge ogni barra non protetta
        .replace(/\\.|\|/g, (m) => (m === '|' ? '\\|' : m));
      const down = Math.min(spanOf(cell, 'rowspan'), rows.length - y);
      for (let c = 0; c < spanOf(cell, 'colspan'); c++, x++) {
        for (let r = 0; r < down; r++) (grid[y + r] ??= [])[x] = c === 0 && r === 0 ? text : '';
        // allineamento: intestazione o, se non lo dice, prima riga di dati
        if (y <= 1 && alignOf(cell) !== '---') aligns[x] ??= cell;
      }
    }
  });
  const columns = grid.reduce((max, r) => Math.max(max, r.length), 0);
  if (!columns) return before;
  const line = (cells: readonly string[]) => `| ${Array.from({ length: columns }, (_, i) => cells[i] ?? '').join(' | ')} |`;
  const divider = `| ${Array.from({ length: columns }, (_, i) => alignOf(aligns[i])).join(' | ')} |`;
  return [...before, [line(grid[0]), divider, ...grid.slice(1).map(line)].join('\n')];
}

/** Converte HTML (documento intero o frammento) in Markdown GFM. Solo nel browser: usa DOMParser. */
export function htmlToMarkdown(html: string, options: MarkdownOptions = DEFAULT_OPTIONS): Conversion {
  const doc = new DOMParser().parseFromString(html.slice(0, MAX_INPUT_CHARS), 'text/html');
  const ctx: Context = { options, refs: new Map(), skipped: 0 };
  let markdown = blocks(Array.from(doc.body.childNodes), ctx, 0).join('\n\n');
  if (ctx.refs.size) markdown += '\n\n' + Array.from(ctx.refs, ([target, n]) => `[${n}]: ${target}`).join('\n');
  return { markdown: markdown ? markdown + '\n' : '', skippedImages: ctx.skipped };
}

/**
 * Cosa usare quando si incolla: il formato HTML degli appunti, salvo che il testo semplice sia già
 * sorgente HTML (copiato da un editor di codice, che negli appunti mette anche la colorazione).
 */
export function pickPaste(html: string, plain: string): string | null {
  if (!html) return null;
  const source = plain.trim();
  if (/^<(!doctype|!--|[a-z][\w-]*[\s/>])/i.test(source) && /<\/[a-z][\w-]*\s*>\s*$|\/>\s*$/i.test(source)) return null;
  return html;
}
