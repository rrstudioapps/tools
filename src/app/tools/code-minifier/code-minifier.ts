// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools

/**
 * Minificatore e formattatore di CSS e HTML scritto a mano, senza dipendenze.
 * Non tocca mai il JavaScript: il contenuto di <script> resta identico, byte per byte.
 * Le funzioni sono pure e sincrone; per input molto grandi la pagina applica un tetto.
 */

export type IndentUnit = '2' | '4' | 'tab';

export function indentString(unit: IndentUnit): string {
  return unit === 'tab' ? '\t' : ' '.repeat(Number(unit));
}

/** Byte UTF-8 di un testo. */
export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export interface SizeStats {
  before: number;
  after: number;
  /** Byte risparmiati (negativo se il risultato è più grande). */
  saved: number;
  /** Percentuale risparmiata con una cifra decimale (0 se l'ingresso è vuoto). */
  percent: number;
}

export function sizeStats(input: string, output: string): SizeStats {
  const before = byteLength(input);
  const after = byteLength(output);
  const saved = before - after;
  const percent = before === 0 ? 0 : Math.round((saved / before) * 1000) / 10;
  return { before, after, saved, percent };
}

/* ======================================================================================
 * CSS
 * ==================================================================================== */

type CssTokType = 'ws' | 'str' | 'com' | 'url' | 'punct' | 'word';
interface CssTok {
  t: CssTokType;
  v: string;
}

const CSS_PUNCT = '{};,>~():[]';
const URL_FUNCS = new Set(['url', 'url-prefix', 'domain']);
/** At-rule i cui blocchi contengono altre regole (non dichiarazioni). */
const RULE_AT = new Set(['@media', '@supports', '@layer', '@container', '@document', '@-moz-document', '@scope', '@starting-style', '@keyframes', '@-webkit-keyframes', '@-moz-keyframes']);
/** Unità di lunghezza per cui «0px» si può scrivere «0». */
const LENGTH_UNITS = new Set(['px', 'em', 'rem', 'ex', 'ch', 'vw', 'vh', 'vmin', 'vmax', 'cm', 'mm', 'in', 'pt', 'pc']);
/** Proprietà dove lasciare le unità allo zero (flex-basis) o che contengono valori non CSS (filtri IE). */
const NO_UNIT_STRIP = new Set(['flex', 'flex-basis']);

/** Spezza il CSS in token: stringhe, commenti, url() non quotati e spazi restano interi. */
function tokenizeCss(src: string): CssTok[] {
  const toks: CssTok[] = [];
  const n = src.length;
  let i = 0;
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) {
      while (i < n && /\s/.test(src[i])) i++;
      toks.push({ t: 'ws', v: ' ' });
    } else if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const stop = end < 0 ? n : end + 2;
      toks.push({ t: 'com', v: src.slice(i, stop) });
      i = stop;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') {
        if (src[j] === '\\') j++;
        j++;
      }
      if (j < n && src[j] === c) j++;
      toks.push({ t: 'str', v: src.slice(i, Math.min(j, n)) });
      i = Math.min(j, n);
    } else if (CSS_PUNCT.includes(c)) {
      toks.push({ t: 'punct', v: c });
      i++;
    } else {
      let j = i;
      while (j < n) {
        const d = src[j];
        if (d === '\\') {
          j += 2;
          continue;
        }
        if (/\s/.test(d) || d === '"' || d === "'" || CSS_PUNCT.includes(d) || (d === '/' && src[j + 1] === '*')) break;
        j++;
      }
      j = Math.min(j, n);
      const word = src.slice(i, j);
      if (src[j] === '(' && URL_FUNCS.has(word.toLowerCase())) {
        let k = j + 1;
        while (k < n && /\s/.test(src[k])) k++;
        if (src[k] !== '"' && src[k] !== "'") {
          let e = k;
          while (e < n && src[e] !== ')') {
            if (src[e] === '\\') e++;
            e++;
          }
          e = Math.min(e, n);
          toks.push({ t: 'url', v: `${word}(${src.slice(k, e).trim()})` });
          i = Math.min(e + 1, n);
          continue;
        }
      }
      toks.push({ t: 'word', v: word });
      i = j;
    }
  }
  return toks;
}

/** Il «:» in posizione i appartiene a un selettore (c'è una «{» prima di «;» o «}»)? */
function colonIsSelector(toks: CssTok[], i: number): boolean {
  for (let j = i + 1; j < toks.length; j++) {
    const t = toks[j];
    if (t.t !== 'punct') continue;
    if (t.v === '{') return true;
    if (t.v === ';' || t.v === '}') return false;
  }
  return false;
}

type BlockKind = 'rules' | 'decl';

function blockKind(first: string | null): BlockKind {
  return first && RULE_AT.has(first) ? 'rules' : 'decl';
}

function normalizeNumber(num: string): string {
  const dot = num.indexOf('.');
  let int = dot < 0 ? num : num.slice(0, dot);
  let frac = dot < 0 ? '' : num.slice(dot + 1);
  frac = frac.replace(/0+$/, '');
  int = int.replace(/^0+(?=\d)/, '');
  if (frac === '') return int === '' ? '0' : int;
  return (int === '0' ? '' : int) + '.' + frac;
}

/** Accorcia i numeri di una parola di valore: 0.50 → .5, 1.0 → 1, e (se sicuro) 0px → 0. */
function shrinkNumbers(word: string, stripUnit: boolean): string {
  return word.replace(/(^|[^\w.#\\-])([+-]?)(\d+\.?\d*|\.\d+)([a-z%]*)(?![\w.%-])/gi, (_m, pre: string, sign: string, num: string, unit: string) => {
    const zero = /^0*\.?0*$/.test(num);
    let n = zero ? '0' : normalizeNumber(num);
    let u = unit;
    if (zero && stripUnit && LENGTH_UNITS.has(u.toLowerCase())) u = '';
    if (zero) return pre + n + u;
    if (n === '') n = '0';
    return pre + sign + n + u;
  });
}

const SHORT_HEX = /^#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3(([0-9a-f])\5)?$/i;

const NO_SPACE_AFTER = new Set(['{', '}', ';', ',', '>', '~', '(', ':', '\n']);
const NO_SPACE_BEFORE = new Set(['{', '}', ';', ',', '>', '~', ')']);

/**
 * Minifica il CSS: toglie commenti (tranne /*! … *​/), spazi inutili e l'ultimo «;» di ogni blocco,
 * accorcia numeri e colori solo dove è sicuro. Stringhe, url(), calc() e proprietà personalizzate restano intatti.
 */
export function minifyCss(src: string): string {
  const toks = tokenizeCss(src);
  const out: string[] = [];
  const stack: BlockKind[] = [];
  let last = '';
  let pendingSpace = false;
  let parenDepth = 0;
  let attrDepth = 0;
  let prop = '';
  let custom = false;
  let first: string | null = null;
  let lastWord = '';

  const emit = (text: string): void => {
    if (text === '') return;
    if (pendingSpace && last !== '' && !NO_SPACE_AFTER.has(last) && !NO_SPACE_BEFORE.has(text[0])) out.push(' ');
    pendingSpace = false;
    out.push(text);
    last = text[text.length - 1];
  };
  const reset = (): void => {
    prop = '';
    custom = false;
    first = null;
  };

  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    const inDecl = stack.length > 0 && stack[stack.length - 1] === 'decl';
    switch (tok.t) {
      case 'ws':
        pendingSpace = true;
        break;
      case 'com':
        if (tok.v.startsWith('/*!')) {
          emit(tok.v);
          out.push('\n');
          last = '\n';
        } else {
          // un commento separa due token come uno spazio
          pendingSpace = true;
        }
        break;
      case 'str':
      case 'url':
        emit(tok.v);
        break;
      case 'word': {
        let v = tok.v;
        if (first === null) first = v.toLowerCase();
        lastWord = v;
        if (inDecl && prop !== '' && !custom && attrDepth === 0) {
          v = shrinkNumbers(v, parenDepth === 0 && !NO_UNIT_STRIP.has(prop));
          if (!prop.includes('filter')) v = v.replace(SHORT_HEX, (_m, a: string, b: string, c: string, d: string, e: string) => `#${a}${b}${c}${e ?? ''}`);
        }
        emit(v);
        break;
      }
      case 'punct': {
        const p = tok.v;
        if (p === ';' || p === '}') {
          // niente «;» doppi e niente «;» prima di «}»
          if (p === '}' && out[out.length - 1] === ';') {
            out.pop();
            last = out.length ? out[out.length - 1].slice(-1) : '';
          }
          if (p === ';' && (last === ';' || last === '{')) {
            pendingSpace = false;
            if (parenDepth === 0) reset();
            break;
          }
        }
        if (p === ':' && ((inDecl && parenDepth === 0 && attrDepth === 0 && prop === '' && lastWord !== '' && !colonIsSelector(toks, i)) || (first !== null && first.startsWith('@') && parenDepth > 0))) {
          // «margin : 0» e «(min-width : 1px)»: lo spazio prima dei due punti non serve
          pendingSpace = false;
        }
        emit(p);
        if (p === '(') parenDepth++;
        else if (p === ')') parenDepth = Math.max(0, parenDepth - 1);
        else if (p === '[') attrDepth++;
        else if (p === ']') attrDepth = Math.max(0, attrDepth - 1);
        else if (p === '{') {
          stack.push(blockKind(first));
          reset();
          parenDepth = 0;
          attrDepth = 0;
        } else if (p === '}') {
          stack.pop();
          reset();
        } else if (p === ';' && parenDepth === 0) reset();
        else if (p === ':' && inDecl && parenDepth === 0 && attrDepth === 0 && prop === '' && lastWord !== '' && !colonIsSelector(toks, i)) {
          prop = lastWord.toLowerCase();
          custom = prop.startsWith('--');
        }
        break;
      }
    }
  }
  return out.join('').trim();
}

/** Riscrive il CSS con una dichiarazione per riga e l'indentazione scelta; i commenti si conservano. */
export function beautifyCss(src: string, indent: string): string {
  const toks = tokenizeCss(src);
  const lines: string[] = [];
  const stack: BlockKind[] = [];
  let cur = '';
  let pendingSpace = false;
  let parenDepth = 0;
  let attrDepth = 0;
  let prop = '';
  let first: string | null = null;
  let lastWord = '';

  const pad = (): string => indent.repeat(stack.length);
  const flush = (): void => {
    if (cur.trim() !== '') lines.push(pad() + cur.trim());
    cur = '';
    pendingSpace = false;
  };
  const add = (text: string, forceSpace = false): void => {
    if (text === '') return;
    const prev = cur.slice(-1);
    if ((pendingSpace || forceSpace) && cur !== '' && prev !== '(' && prev !== '[' && !' '.includes(prev) && text[0] !== ')' && text[0] !== ',' && text[0] !== ';' && text[0] !== ']') cur += ' ';
    pendingSpace = false;
    cur += text;
  };
  const resetStmt = (): void => {
    prop = '';
    first = null;
  };
  const nextSignificant = (from: number): CssTok | undefined => {
    for (let j = from; j < toks.length; j++) if (toks[j].t !== 'ws') return toks[j];
    return undefined;
  };

  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    const inDecl = stack.length > 0 && stack[stack.length - 1] === 'decl';
    const inValue = inDecl && prop !== '';
    const atPrelude = first !== null && first.startsWith('@');
    switch (tok.t) {
      case 'ws':
        pendingSpace = true;
        break;
      case 'com': {
        flush();
        const parts = tok.v.split('\n').map((l) => l.trim());
        lines.push(pad() + parts.map((l, k) => (k === 0 ? l : (l.startsWith('*') ? ' ' : '') + l)).join('\n' + pad()));
        break;
      }
      case 'str':
      case 'url':
        add(tok.v);
        break;
      case 'word':
        if (first === null) first = tok.v.toLowerCase();
        lastWord = tok.v;
        add(tok.v);
        break;
      case 'punct': {
        const p = tok.v;
        if (p === '(') {
          add('(');
          parenDepth++;
        } else if (p === ')') {
          parenDepth = Math.max(0, parenDepth - 1);
          pendingSpace = false;
          cur += ')';
        } else if (p === '[') {
          add('[');
          attrDepth++;
        } else if (p === ']') {
          attrDepth = Math.max(0, attrDepth - 1);
          pendingSpace = false;
          cur += ']';
        } else if (p === ',') {
          pendingSpace = false;
          cur += ',';
          if (parenDepth === 0 && !inValue && !atPrelude) flush();
          else pendingSpace = true;
        } else if (p === ':') {
          if (inDecl && parenDepth === 0 && attrDepth === 0 && prop === '' && lastWord !== '' && !colonIsSelector(toks, i)) {
            pendingSpace = false;
            cur += ':';
            pendingSpace = true;
            prop = lastWord.toLowerCase();
          } else if (parenDepth > 0 && atPrelude) {
            pendingSpace = false;
            cur += ':';
            pendingSpace = true;
          } else {
            add(':');
            pendingSpace = false;
          }
        } else if ((p === '>' || p === '~') && attrDepth === 0 && parenDepth === 0 && !inValue && !atPrelude) {
          add(p, true);
          const nx = nextSignificant(i + 1);
          pendingSpace = !(nx && nx.t === 'word' && nx.v.startsWith('='));
        } else if (p === '>' || p === '~') {
          add(p);
        } else if (p === ';') {
          if (parenDepth > 0) {
            cur += ';';
          } else {
            pendingSpace = false;
            cur += ';';
            flush();
            resetStmt();
          }
        } else if (p === '{') {
          const kind = blockKind(first);
          const nx = nextSignificant(i + 1);
          if (nx && nx.t === 'punct' && nx.v === '}') {
            // blocco vuoto: «a {}» su una riga
            add('{}', true);
            flush();
            i = toks.indexOf(nx, i + 1);
            resetStmt();
            if (stack.length === 0) lines.push('');
          } else {
            add('{', true);
            flush();
            stack.push(kind);
            resetStmt();
            parenDepth = 0;
            attrDepth = 0;
          }
        } else if (p === '}') {
          if (cur.trim() !== '' && inDecl && !cur.trimEnd().endsWith(';')) cur = cur.trimEnd() + ';';
          flush();
          stack.pop();
          lines.push(pad() + '}');
          resetStmt();
          if (stack.length === 0) lines.push('');
        }
        break;
      }
    }
  }
  flush();
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

/* ======================================================================================
 * HTML
 * ==================================================================================== */

type HtmlTokType = 'text' | 'comment' | 'decl' | 'open' | 'close' | 'raw';
interface HtmlTok {
  t: HtmlTokType;
  v: string;
  name: string;
}

const VOID_TAGS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);
/** Elementi il cui contenuto resta identico: spazi, a capo e tag interni compresi. */
const RAW_TAGS = new Set(['script', 'style', 'textarea', 'pre', 'title', 'xmp']);
/** Elementi attorno ai quali gli spazi non contano (blocchi, tabelle, liste, intestazione del documento). */
const BLOCK_TAGS = new Set([
  'html', 'head', 'body', 'title', 'meta', 'link', 'base', 'style', 'script', 'noscript', 'template', 'div', 'p', 'ul', 'ol', 'li', 'dl', 'dt', 'dd',
  'table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'section', 'article', 'header', 'footer', 'nav', 'main',
  'aside', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hgroup', 'form', 'fieldset', 'legend', 'blockquote', 'pre', 'hr', 'br', 'address', 'figure',
  'figcaption', 'details', 'summary', 'dialog', 'menu', 'option', 'optgroup', 'search',
]);
const WS_RUN = /[ \t\n\r\f]+/g;

interface ParsedTag {
  v: string;
  name: string;
  self: boolean;
  end: number;
}

/** Legge un tag di apertura da `i` (che punta a «<»): nome, attributi con uno spazio solo tra l'uno e l'altro, valori intatti. */
function parseOpenTag(src: string, i: number): ParsedTag {
  const n = src.length;
  let j = i + 1;
  const ns = j;
  while (j < n && !/[\s/>]/.test(src[j])) j++;
  const name = src.slice(ns, j);
  const attrs: string[] = [];
  let self = false;
  while (j < n) {
    while (j < n && /\s/.test(src[j])) j++;
    if (j >= n) break;
    if (src[j] === '>') {
      j++;
      break;
    }
    if (src[j] === '/') {
      if (src[j + 1] === '>') {
        self = true;
        j += 2;
        break;
      }
      j++;
      continue;
    }
    const as = j;
    while (j < n && !/[\s=>]/.test(src[j]) && !(src[j] === '/' && src[j + 1] === '>')) j++;
    let attr = src.slice(as, j);
    let k = j;
    while (k < n && /\s/.test(src[k])) k++;
    if (src[k] === '=') {
      k++;
      while (k < n && /\s/.test(src[k])) k++;
      const q = src[k];
      let e = k;
      if (q === '"' || q === "'") {
        e = src.indexOf(q, k + 1);
        e = e < 0 ? n : e + 1;
      } else {
        while (e < n && !/[\s>]/.test(src[e])) e++;
      }
      attr += '=' + src.slice(k, e);
      j = e;
    }
    if (attr !== '') attrs.push(attr);
  }
  return { v: `<${name}${attrs.map((a) => ' ' + a).join('')}${self ? '/>' : '>'}`, name: name.toLowerCase(), self, end: j };
}

function isTagStart(src: string, i: number): boolean {
  if (src[i] !== '<') return false;
  const c = src[i + 1] ?? '';
  return /[a-zA-Z]/.test(c) || c === '!' || c === '?' || (c === '/' && /[a-zA-Z]/.test(src[i + 2] ?? ''));
}

function tokenizeHtml(src: string): HtmlTok[] {
  const toks: HtmlTok[] = [];
  const n = src.length;
  let i = 0;
  let textStart = 0;
  const flushText = (to: number): void => {
    if (to > textStart) toks.push({ t: 'text', v: src.slice(textStart, to), name: '' });
  };
  while (i < n) {
    if (!isTagStart(src, i)) {
      i++;
      continue;
    }
    flushText(i);
    if (src.startsWith('<!--', i)) {
      const end = src.indexOf('-->', i + 4);
      const stop = end < 0 ? n : end + 3;
      toks.push({ t: 'comment', v: src.slice(i, stop), name: '' });
      i = stop;
    } else if (src[i + 1] === '!' || src[i + 1] === '?') {
      const end = src.indexOf('>', i);
      const stop = end < 0 ? n : end + 1;
      toks.push({ t: 'decl', v: src.slice(i, stop), name: '' });
      i = stop;
    } else if (src[i + 1] === '/') {
      const end = src.indexOf('>', i);
      const stop = end < 0 ? n : end + 1;
      const name = /^<\/([^\s/>]+)/.exec(src.slice(i, stop))?.[1] ?? '';
      toks.push({ t: 'close', v: `</${name}>`, name: name.toLowerCase() });
      i = stop;
    } else {
      const tag = parseOpenTag(src, i);
      toks.push({ t: 'open', v: tag.v, name: tag.name });
      i = tag.end;
      if (RAW_TAGS.has(tag.name) && !tag.self) {
        const re = new RegExp(`</${tag.name}(?=[\\s/>])`, 'i');
        const m = re.exec(src.slice(i));
        const rawEnd = m ? i + m.index : n;
        if (rawEnd > i) toks.push({ t: 'raw', v: src.slice(i, rawEnd), name: tag.name });
        if (m) {
          const close = src.indexOf('>', rawEnd);
          const stop = close < 0 ? n : close + 1;
          toks.push({ t: 'close', v: `</${tag.name}>`, name: tag.name });
          i = stop;
        } else {
          i = n;
        }
      }
    }
    textStart = i;
  }
  flushText(n);
  return toks;
}

function isConditionalComment(v: string): boolean {
  return v.startsWith('<!--[if') || v.startsWith('<!--<!') || v.includes('<![endif]') || v === '<!-->';
}

/** Il token segna un confine dove gli spazi non contano (blocco, commento, doctype, inizio o fine documento)? */
function isBoundary(tok: HtmlTok | undefined): boolean {
  if (!tok) return true;
  if (tok.t === 'open' || tok.t === 'close') return BLOCK_TAGS.has(tok.name);
  return tok.t === 'decl' || tok.t === 'comment';
}

/** Elementi che non si vedono: gli spazi ai loro lati separano comunque il testo prima e dopo. */
const HIDDEN_TAGS = new Set(['script', 'style', 'template', 'link', 'meta', 'base', 'noscript']);
const isHidden = (tok: HtmlTok): boolean => (tok.t === 'raw' || tok.t === 'open' || tok.t === 'close') && HIDDEN_TAGS.has(tok.name);
const isBlank = (tok: HtmlTok): boolean => tok.t === 'text' && tok.v.trim() === '';

/** Toglie i commenti normali (non i condizionali) e unisce i testi rimasti vicini. */
function dropComments(toks: HtmlTok[]): HtmlTok[] {
  const out: HtmlTok[] = [];
  for (const tok of toks) {
    if (tok.t === 'comment' && !isConditionalComment(tok.v)) continue;
    const prev = out[out.length - 1];
    if (tok.t === 'text' && prev && prev.t === 'text') prev.v += tok.v;
    else out.push({ ...tok });
  }
  return out;
}

/**
 * Minifica l'HTML: toglie i commenti (non i condizionali) e comprime gli spazi bianchi, ma non dentro
 * <pre>, <textarea>, <script>, <style>; tra due elementi inline resta uno spazio.
 */
export function minifyHtml(src: string): string {
  const toks = dropComments(tokenizeHtml(src));
  let out = '';
  // vero se uno spazio qui non si vedrebbe: dopo un blocco o dopo un altro spazio, anche con uno <script> in mezzo
  let edge = true;
  for (let i = 0; i < toks.length; i++) {
    const tok = toks[i];
    if (tok.t !== 'text') {
      out += tok.v;
      if (!isHidden(tok)) edge = isBoundary(tok);
      continue;
    }
    let s = tok.v.replace(WS_RUN, ' ');
    if (edge) s = s.replace(/^ /, '');
    let next = i + 1;
    if (toks[next] && isHidden(toks[next])) while (toks[next] && (isHidden(toks[next]) || isBlank(toks[next]))) next++;
    if (isBoundary(toks[next])) s = s.replace(/ $/, '');
    out += s;
    if (s !== '') edge = s.endsWith(' ') && toks[i + 1] !== undefined && isHidden(toks[i + 1]);
  }
  return out.trim();
}

/** Estrae il testo di una serie di token inline (testo, tag inline, contenuto grezzo) con spazi compressi. */
function inlineText(toks: HtmlTok[], from: number): { text: string; end: number } {
  let text = '';
  let pending = false;
  let j = from;
  for (; j < toks.length; j++) {
    const tok = toks[j];
    if (tok.t === 'text') {
      const s = tok.v.replace(WS_RUN, ' ');
      if (s.trim() === '') {
        pending = true;
        continue;
      }
      if (s.startsWith(' ')) pending = true;
      if (pending && text !== '') text += ' ';
      text += s.trim();
      pending = s.endsWith(' ');
    } else if (tok.t === 'raw') {
      text += tok.v;
      pending = false;
    } else if ((tok.t === 'open' || tok.t === 'close') && !BLOCK_TAGS.has(tok.name)) {
      if (pending && text !== '') text += ' ';
      pending = false;
      text += tok.v;
    } else break;
  }
  return { text, end: j };
}

/** Riscrive l'HTML con un elemento a blocco per riga e l'indentazione scelta. */
export function beautifyHtml(src: string, indent: string): string {
  const toks = dropCommentsKeep(tokenizeHtml(src));
  const lines: string[] = [];
  let depth = 0;
  const push = (text: string): void => {
    lines.push(indent.repeat(depth) + text);
  };

  let i = 0;
  while (i < toks.length) {
    const tok = toks[i];
    if (tok.t === 'decl' || tok.t === 'comment') {
      push(tok.v.split('\n').map((l, k) => (k === 0 ? l : l.trimEnd())).join('\n'));
      i++;
    } else if (tok.t === 'open' && BLOCK_TAGS.has(tok.name)) {
      const isVoid = VOID_TAGS.has(tok.name) || tok.v.endsWith('/>');
      if (isVoid) {
        push(tok.v);
        i++;
      } else if (RAW_TAGS.has(tok.name)) {
        const raw = toks[i + 1]?.t === 'raw' ? toks[i + 1] : undefined;
        const closeIdx = i + (raw ? 2 : 1);
        const close = toks[closeIdx]?.t === 'close' && toks[closeIdx].name === tok.name ? toks[closeIdx] : undefined;
        const closeText = close ? close.v : '';
        if (tok.name === 'style' && raw && raw.v.trim() !== '') {
          push(tok.v);
          depth++;
          for (const l of beautifyCss(raw.v, indent).split('\n')) lines.push(l === '' ? '' : indent.repeat(depth) + l);
          depth--;
          push(closeText);
        } else {
          push(tok.v + (raw ? raw.v : '') + closeText);
        }
        i = close ? closeIdx + 1 : closeIdx;
      } else {
        const run = inlineText(toks, i + 1);
        const stop = toks[run.end];
        if (run.text !== '' && stop && stop.t === 'close' && stop.name === tok.name) {
          push(tok.v + run.text + stop.v);
          i = run.end + 1;
        } else {
          push(tok.v);
          depth++;
          i++;
        }
      }
    } else if (tok.t === 'close' && BLOCK_TAGS.has(tok.name)) {
      depth = Math.max(0, depth - 1);
      push(tok.v);
      i++;
    } else {
      // testo e tag inline: una riga finché non arriva un blocco
      const run = inlineText(toks, i);
      if (run.text !== '') push(run.text);
      i = run.end > i ? run.end : i + 1;
    }
  }
  return lines.join('\n');
}

/** Per il formattatore i commenti restano (anche quelli normali), ma i testi vicini si uniscono. */
function dropCommentsKeep(toks: HtmlTok[]): HtmlTok[] {
  const out: HtmlTok[] = [];
  for (const tok of toks) {
    const prev = out[out.length - 1];
    if (tok.t === 'text' && prev && prev.t === 'text') prev.v += tok.v;
    else out.push({ ...tok });
  }
  return out;
}

/* ======================================================================================
 * Interfaccia comune
 * ==================================================================================== */

export type Lang = 'css' | 'html';
export type Action = 'minify' | 'beautify';

/** Tetto sulla dimensione dell'ingresso (caratteri) per non bloccare il browser. */
export const MAX_INPUT = 2_000_000;

export function transform(lang: Lang, action: Action, src: string, unit: IndentUnit): string {
  const input = src.length > MAX_INPUT ? src.slice(0, MAX_INPUT) : src;
  if (lang === 'css') return action === 'minify' ? minifyCss(input) : beautifyCss(input, indentString(unit));
  return action === 'minify' ? minifyHtml(input) : beautifyHtml(input, indentString(unit));
}
