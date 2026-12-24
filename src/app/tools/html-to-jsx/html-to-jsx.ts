// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Da HTML/SVG a JSX senza DOM: un piccolo lettore di markup conserva maiuscole di SVG, ordine degli attributi e
// spazi significativi. Il markup non viene mai interpretato dal browser.
import { decodeHtml } from '../html-entities/entities';

export const MAX_INPUT_CHARS = 500_000;
export const MAX_DEPTH = 200;

export interface JsxOptions {
  /** Racchiude il risultato in una funzione componente. */
  component: boolean;
  name: string;
  /** Passa `{...props}` all'elemento radice (solo con il componente e un'unica radice). */
  spreadProps: boolean;
  typescript: boolean;
  comments: boolean;
  indent: 2 | 4;
}

export const DEFAULT_OPTIONS: JsxOptions = { component: false, name: 'Component', spreadProps: true, typescript: true, comments: true, indent: 2 };

export type WarningCode = 'events' | 'scripts' | 'important' | 'badAttr' | 'badTag' | 'duplicate' | 'unclosed' | 'stray' | 'jsUrl' | 'depth';

export interface Warning {
  code: WarningCode;
  /** Nomi coinvolti, separati da virgole (vuoto se non servono). */
  names: string;
}

export interface JsxResult {
  code: string;
  warnings: Warning[];
}

interface Attr {
  name: string;
  /** null: attributo senza valore. */
  value: string | null;
}

export interface ElementNode {
  kind: 'element';
  tag: string;
  attrs: Attr[];
  children: Node[];
}

export type Node = ElementNode | { kind: 'text'; value: string } | { kind: 'comment'; value: string };

type Warn = (code: WarningCode, name?: string) => void;

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'param', 'keygen']);
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title']);
const BLOCK = new Set(
  ('address article aside blockquote body caption col colgroup dd details dialog div dl dt fieldset figcaption figure footer form ' +
    'h1 h2 h3 h4 h5 h6 head header hr html legend li link main menu meta nav ol optgroup option p pre script section source style summary ' +
    'table tbody td tfoot th thead title tr ul br svg g defs path rect circle ellipse line polyline polygon lineargradient radialgradient stop ' +
    'clippath mask pattern symbol use marker filter desc metadata').split(' '),
);
const P_CLOSERS = new Set('address article aside blockquote details div dl fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr main menu nav ol p pre section table ul'.split(' '));
/** Tag di chiusura facoltativa: aprendo `chiave` si chiudono `close`, senza risalire oltre `stop`. */
const IMPLIED = new Map<string, { close: string[]; stop: string[] }>(Object.entries({
  li: { close: ['li'], stop: ['ul', 'ol', 'menu'] },
  dt: { close: ['dt', 'dd'], stop: ['dl'] },
  dd: { close: ['dt', 'dd'], stop: ['dl'] },
  tr: { close: ['tr'], stop: ['table'] },
  td: { close: ['td', 'th'], stop: ['tr', 'table'] },
  th: { close: ['td', 'th'], stop: ['tr', 'table'] },
  thead: { close: ['thead', 'tbody', 'tfoot'], stop: ['table'] },
  tbody: { close: ['thead', 'tbody', 'tfoot'], stop: ['table'] },
  tfoot: { close: ['thead', 'tbody', 'tfoot'], stop: ['table'] },
  option: { close: ['option'], stop: ['select', 'datalist', 'optgroup'] },
  optgroup: { close: ['option', 'optgroup'], stop: ['select'] },
}));
const OPTIONAL_END = new Set('li dt dd tr td th thead tbody tfoot option optgroup p head body html colgroup'.split(' '));

const SVG_TAGS = new Map(
  ('altGlyph animateMotion animateTransform clipPath feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix ' +
    'feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage ' +
    'feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence foreignObject ' +
    'linearGradient radialGradient textPath')
    .split(' ')
    .map((t) => [t.toLowerCase(), t]),
);

/** Nomi React dei soli attributi che differiscono da quelli HTML/SVG (chiave in minuscolo). */
const ATTR_NAMES = new Map<string, string>([
  ['class', 'className'],
  ['for', 'htmlFor'],
  ...(
    'accessKey allowFullScreen autoCapitalize autoComplete autoCorrect autoFocus autoPlay cellPadding cellSpacing charSet colSpan ' +
    'contentEditable controlsList crossOrigin dateTime encType enterKeyHint fetchPriority formAction formEncType formMethod ' +
    'formNoValidate formTarget frameBorder hrefLang httpEquiv imageSizes imageSrcSet inputMode maxLength mediaGroup minLength ' +
    'noModule noValidate playsInline readOnly referrerPolicy rowSpan spellCheck srcDoc srcLang srcSet tabIndex useMap itemProp ' +
    'itemScope itemType itemID itemRef popoverTarget popoverTargetAction disablePictureInPicture disableRemotePlayback ' +
    // SVG
    'attributeName attributeType baseFrequency baseProfile calcMode clipPathUnits diffuseConstant edgeMode filterUnits ' +
    'glyphRef gradientTransform gradientUnits kernelMatrix kernelUnitLength keyPoints keySplines keyTimes lengthAdjust ' +
    'limitingConeAngle markerHeight markerUnits markerWidth maskContentUnits maskUnits numOctaves pathLength patternContentUnits ' +
    'patternTransform patternUnits pointsAtX pointsAtY pointsAtZ preserveAlpha preserveAspectRatio primitiveUnits refX refY ' +
    'repeatCount repeatDur requiredExtensions requiredFeatures specularConstant specularExponent spreadMethod startOffset ' +
    'stdDeviation stitchTiles surfaceScale systemLanguage tableValues targetX targetY textLength viewBox viewTarget ' +
    'xChannelSelector yChannelSelector zoomAndPan'
  )
    .split(' ')
    .map((n): [string, string] => [n.toLowerCase(), n]),
  ...(
    'accent-height alignment-baseline arabic-form baseline-shift cap-height clip-path clip-rule color-interpolation ' +
    'color-interpolation-filters color-profile color-rendering dominant-baseline enable-background fill-opacity fill-rule ' +
    'flood-color flood-opacity font-family font-size font-size-adjust font-stretch font-style font-variant font-weight glyph-name ' +
    'glyph-orientation-horizontal glyph-orientation-vertical horiz-adv-x horiz-origin-x image-rendering letter-spacing ' +
    'lighting-color marker-end marker-mid marker-start overline-position overline-thickness paint-order panose-1 pointer-events ' +
    'rendering-intent shape-rendering stop-color stop-opacity strikethrough-position strikethrough-thickness stroke-dasharray ' +
    'stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width text-anchor text-decoration ' +
    'text-rendering transform-origin underline-position underline-thickness unicode-bidi unicode-range units-per-em v-alphabetic ' +
    'v-hanging v-ideographic v-mathematical vector-effect vert-adv-y vert-origin-x vert-origin-y word-spacing writing-mode ' +
    'x-height accept-charset http-equiv xlink:actuate xlink:arcrole xlink:href xlink:role xlink:show xlink:title xlink:type ' +
    'xml:base xml:lang xml:space xmlns:xlink'
  )
    .split(' ')
    .map((n): [string, string] => [n, camel(n)]),
]);

const EVENTS = new Map(
  ('Abort AnimationEnd AnimationIteration AnimationStart AuxClick BeforeInput Blur CanPlay CanPlayThrough Change Click Close ' +
    'ContextMenu Copy Cut DoubleClick Drag DragEnd DragEnter DragLeave DragOver DragStart Drop DurationChange Ended Error Focus ' +
    'Input Invalid KeyDown KeyPress KeyUp Load LoadedData LoadedMetadata LoadStart MouseDown MouseEnter MouseLeave MouseMove ' +
    'MouseOut MouseOver MouseUp Paste Pause Play Playing PointerCancel PointerDown PointerEnter PointerLeave PointerMove ' +
    'PointerOut PointerOver PointerUp Progress RateChange Reset Resize Scroll Seeked Seeking Select Stalled Submit Suspend ' +
    'TimeUpdate Toggle TouchCancel TouchEnd TouchMove TouchStart TransitionEnd VolumeChange Waiting Wheel')
    .split(' ')
    .map((e) => ['on' + e.toLowerCase(), 'on' + e]),
);
EVENTS.set('ondblclick', 'onDoubleClick');

const BOOLEAN = new Set(
  ('allowFullScreen async autoFocus autoPlay checked controls default defer disabled disablePictureInPicture disableRemotePlayback ' +
    'formNoValidate hidden inert itemScope loop multiple muted noModule noValidate open playsInline readOnly required reversed selected ' +
    'defaultChecked').split(' '),
);
const NUMERIC = new Set(['tabIndex', 'colSpan', 'rowSpan', 'maxLength', 'minLength', 'size', 'rows', 'cols', 'span', 'start']);

function camel(name: string): string {
  return name.replace(/[-:]([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

// ---------- lettura ----------

const decode = (s: string): string => decodeHtml(s).text;

/** Legge il markup in un albero; chiude da sé i tag lasciati aperti e ignora le chiusure spaiate. */
export function parseMarkup(source: string, warn: Warn = () => {}): Node[] {
  const s = source.replace(/\r\n?/g, '\n');
  const root: ElementNode = { kind: 'element', tag: '', attrs: [], children: [] };
  const stack: ElementNode[] = [root];
  const top = () => stack[stack.length - 1];
  let text = '';
  const flush = () => {
    if (text) top().children.push({ kind: 'text', value: decode(text) });
    text = '';
  };
  // cursore con espressioni «sticky»: la lettura resta lineare
  let i = 0;
  const match = (re: RegExp): RegExpExecArray | null => {
    re.lastIndex = i;
    const m = re.exec(s);
    if (m) i = re.lastIndex;
    return m;
  };
  const until = (mark: string): string => {
    const end = s.indexOf(mark, i);
    const chunk = s.slice(i, end < 0 ? s.length : end);
    i = end < 0 ? s.length : end + mark.length;
    return chunk;
  };

  let closing: RegExpExecArray | null = null;
  while (i < s.length) {
    if (s[i] !== '<') {
      const next = s.indexOf('<', i);
      const end = next < 0 ? s.length : next;
      text += s.slice(i, end);
      i = end;
    } else if (s.startsWith('<!--', i)) {
      flush();
      i += 4;
      top().children.push({ kind: 'comment', value: until('-->') });
    } else if (s.startsWith('<![CDATA[', i)) {
      i += 9;
      text += until(']]>').replace(/&/g, '&amp;');
    } else if (s[i + 1] === '!' || s[i + 1] === '?') {
      until('>');
    } else if ((closing = match(/<\/([A-Za-z][^\s/>]*)[^>]*>/y))) {
      flush();
      closeTag(closing[1]);
    } else {
      const open = match(/<([A-Za-z][^\s/<>]*)/y);
      if (!open) {
        text += '<';
        i++;
        continue;
      }
      flush();
      openTag(open[1]);
    }
  }
  flush();
  for (const el of stack.slice(1)) if (!OPTIONAL_END.has(el.tag.toLowerCase())) warn('unclosed', el.tag);
  return root.children;

  function closeTag(name: string): void {
    const lower = name.toLowerCase();
    if (lower === 'br') {
      top().children.push({ kind: 'element', tag: 'br', attrs: [], children: [] });
      return;
    }
    for (let k = stack.length - 1; k > 0; k--) {
      if (stack[k].tag.toLowerCase() !== lower) continue;
      for (const el of stack.slice(k + 1)) if (!OPTIONAL_END.has(el.tag.toLowerCase())) warn('unclosed', el.tag);
      stack.length = k;
      return;
    }
    if (!VOID.has(lower)) warn('stray', name);
  }

  function openTag(name: string): void {
    const lower = name.toLowerCase();
    const attrs: Attr[] = [];
    let selfClosing = false;
    for (;;) {
      match(/\s*/y);
      if (i >= s.length) break;
      if (match(/>/y)) break;
      if (match(/\/>/y)) {
        selfClosing = true;
        break;
      }
      if (match(/\//y)) continue;
      const attr = match(/([^\s/>][^\s/>=]*)/y);
      if (!attr) break;
      let value: string | null = null;
      if (match(/\s*=\s*/y)) {
        const quoted = match(/"([^"]*)"?|'([^']*)'?/y);
        value = decode(quoted ? (quoted[1] ?? quoted[2] ?? '') : (match(/[^\s>]*/y)?.[0] ?? ''));
      }
      attrs.push({ name: attr[1], value });
    }
    closeImplied(lower);
    const el: ElementNode = { kind: 'element', tag: name, attrs, children: [] };
    top().children.push(el);
    if (selfClosing || VOID.has(lower)) return;
    if (RAW_TEXT.has(lower)) {
      const end = new RegExp(`</${lower}(?=[\\s/>])[^>]*>`, 'ig');
      end.lastIndex = i;
      const m = end.exec(s);
      const body = s.slice(i, m ? m.index : s.length);
      i = m ? end.lastIndex : s.length;
      if (!m) warn('unclosed', name);
      if (body) el.children.push({ kind: 'text', value: lower === 'textarea' || lower === 'title' ? decode(body) : body });
      return;
    }
    if (stack.length > MAX_DEPTH) {
      warn('depth');
      return;
    }
    stack.push(el);
  }

  function closeImplied(lower: string): void {
    if (P_CLOSERS.has(lower) && top().tag.toLowerCase() === 'p') stack.pop();
    const rule = IMPLIED.get(lower);
    if (!rule) return;
    for (let k = stack.length - 1; k > 0; k--) {
      const tag = stack[k].tag.toLowerCase();
      if (rule.stop.includes(tag)) return;
      if (rule.close.includes(tag)) stack.length = k;
    }
  }
}

// ---------- attributi ----------

/** Divide lo stile in dichiarazioni rispettando virgolette e parentesi (es. url("a;b")). */
export function parseStyle(style: string): [string, string][] {
  const css = style.replace(/\/\*[\s\S]*?(\*\/|$)/g, '');
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let part = '';
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (quote) {
      if (c === '\\') {
        part += c + (css[++i] ?? '');
        continue;
      }
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ';' && depth <= 0) {
      parts.push(part);
      part = '';
      continue;
    }
    part += c;
  }
  parts.push(part);
  const out: [string, string][] = [];
  for (const p of parts) {
    const colon = p.indexOf(':');
    const prop = p.slice(0, colon).trim();
    const value = p.slice(colon + 1).trim();
    if (colon > 0 && prop && value) out.push([styleProperty(prop), value]);
  }
  return out;
}

/** `-webkit-box` → `WebkitBox`, `-ms-x` → `msX`; le variabili CSS restano come sono. */
export function styleProperty(prop: string): string {
  if (prop.startsWith('--')) return prop;
  return camel(prop.toLowerCase().replace(/^-ms-/, 'ms-'));
}

/** Stringa JavaScript tra virgolette, con i caratteri invisibili resi visibili. */
function jsString(value: string): string {
  return JSON.stringify(value).replace(/[\u007f-\u00a0\u00ad\u2000-\u200f\u2028-\u202f\ufeff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

function escapeEntities(value: string): string {
  return value
    .replace(/&(?=#[0-9]+;|#[xX][0-9a-fA-F]+;|[A-Za-z][A-Za-z0-9]*;)/g, '&amp;')
    .replace(/[\u007f-\u00a0\u00ad\u2000-\u200f\u2028-\u202f\ufeff]/g, (c) => (c === '\u00a0' ? '&nbsp;' : `&#x${c.charCodeAt(0).toString(16).toUpperCase()};`));
}

function attribute(name: string, value: string): string {
  // eslint-disable-next-line no-control-regex
  return /["\u0000-\u001f]/.test(value) ? `${name}={${jsString(value)}}` : `${name}="${escapeEntities(value)}"`;
}

function styleAttribute(value: string, warn: Warn): string {
  const entries = new Map<string, string>();
  for (const [prop, raw] of parseStyle(value)) {
    let v = raw;
    if (/!\s*important$/i.test(v)) {
      v = v.replace(/!\s*important$/i, '').trimEnd();
      warn('important', prop);
    }
    entries.set(prop, v);
  }
  if (!entries.size) return '';
  const body = [...entries].map(([p, v]) => `${/^[A-Za-z_$][\w$]*$/.test(p) ? p : jsString(p)}: ${jsString(v)}`);
  return `style={{ ${body.join(', ')} }}`;
}

/** Testo di una `<option>`, per il valore predefinito di `<select>`. */
function optionValue(option: ElementNode): string {
  const value = option.attrs.find((a) => a.name.toLowerCase() === 'value');
  if (value) return value.value ?? '';
  return option.children.map((c) => (c.kind === 'text' ? c.value : '')).join('').replace(/[ \t\n\f]+/g, ' ').trim();
}

function selectedValues(el: ElementNode): string[] {
  return el.children.flatMap((c) => {
    if (c.kind !== 'element') return [];
    if (c.tag.toLowerCase() === 'option') return c.attrs.some((a) => a.name.toLowerCase() === 'selected') ? [optionValue(c)] : [];
    return selectedValues(c);
  });
}

const VALUE_INPUTS = new Set(['button', 'submit', 'reset', 'hidden', 'checkbox', 'radio', 'image']);

function attributes(el: ElementNode, tag: string, warn: Warn): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const type = el.attrs.find((a) => a.name.toLowerCase() === 'type')?.value?.toLowerCase() ?? 'text';
  const add = (name: string, code: string) => {
    if (seen.has(name)) return warn('duplicate', name);
    seen.add(name);
    if (code) out.push(code);
  };
  for (const { name: rawName, value } of el.attrs) {
    const lower = rawName.toLowerCase();
    if (lower.startsWith('on')) {
      const event = EVENTS.get(lower);
      if (!event) {
        warn('badAttr', rawName);
        continue;
      }
      warn('events', lower);
      const original = (value ?? '').replace(/\*\//g, '* /').trim();
      add(event, `${event}={() => {${original ? ` /* ${original} */ ` : ''}}}`);
      continue;
    }
    // in HTML le maiuscole non contano: un nome tutto maiuscolo si scrive minuscolo
    let name = ATTR_NAMES.get(lower) ?? (/^(data|aria)-/.test(lower) || rawName === rawName.toUpperCase() ? lower : rawName);
    // niente spazi dei nomi (inkscape:label, v-bind:x) né sintassi dei framework (@click, [x], *ngIf)
    if (!/^[A-Za-z_$][\w$-]*$/.test(name)) {
      warn('badAttr', rawName);
      continue;
    }
    if (tag === 'input' && name === 'value' && !VALUE_INPUTS.has(type)) name = 'defaultValue';
    if (tag === 'input' && name === 'checked') name = 'defaultChecked';
    if (tag === 'option' && lower === 'selected') continue;
    if (name === 'style') {
      add(name, styleAttribute(value ?? '', warn));
      continue;
    }
    if (BOOLEAN.has(name)) {
      add(name, name);
      continue;
    }
    if (value === null) {
      // senza valore: in HTML è la stringa vuota; per data-* in React si scrive esplicita
      add(name, name === 'download' || name === 'capture' ? name : `${name}=""`);
      continue;
    }
    if (NUMERIC.has(name) && /^\s*-?\d{1,9}\s*$/.test(value)) {
      add(name, `${name}={${Number(value)}}`);
      continue;
    }
    if (/^\s*javascript:/i.test(value)) warn('jsUrl', name);
    const clean = name === 'className' || name === 'd' || name === 'points' ? value.replace(/[ \t\n\f]+/g, ' ').trim() : value;
    add(name, attribute(name, clean));
  }
  return out;
}

// ---------- scrittura ----------

interface Context {
  options: JsxOptions;
  warn: Warn;
  /** Elemento radice che riceve `{...props}`. */
  spreadOn?: Node;
}

/** Un pezzo di un elemento: righe di codice, oppure uno spazio significativo tra due pezzi. */
type Piece = { kind: 'lines'; lines: string[] } | { kind: 'space' };

function textCode(value: string): string {
  return /[{}<>]/.test(value) ? `{${jsString(value)}}` : escapeEntities(value);
}

/** Elemento o testo non fatto di soli spazi. */
const isSolid = (node: Node): boolean => node.kind === 'element' || (node.kind === 'text' && /[^ \t\n\f]/.test(node.value));
const isBlock = (node: Node | undefined): boolean => node?.kind === 'element' && BLOCK.has(node.tag.toLowerCase());

function childPieces(children: Node[], parentBlock: boolean, preserve: boolean, svg: boolean, ctx: Context): Piece[] {
  // si scartano prima i nodi che non producono nulla, così gli spazi si valutano sui vicini veri
  const kept: Node[] = [];
  for (const child of children) {
    if (child.kind === 'comment' && !ctx.options.comments) continue;
    if (child.kind === 'element' && child.tag.toLowerCase() === 'script') {
      ctx.warn('scripts');
      continue;
    }
    const last = kept[kept.length - 1];
    if (child.kind === 'text' && last?.kind === 'text') kept[kept.length - 1] = { kind: 'text', value: last.value + child.value };
    else kept.push(child);
  }
  const pieces: Piece[] = [];
  const space = () => {
    if (pieces[pieces.length - 1]?.kind !== 'space') pieces.push({ kind: 'space' });
  };
  kept.forEach((child, index) => {
    if (child.kind === 'comment') {
      const body = child.value.trim().replace(/\*\//g, '* /');
      if (body) pieces.push({ kind: 'lines', lines: `{/* ${body} */}`.split('\n') });
    } else if (child.kind === 'element') {
      const lines = elementLines(child, preserve, svg, ctx);
      if (lines.length) pieces.push({ kind: 'lines', lines });
    } else if (preserve) {
      if (child.value) pieces.push({ kind: 'lines', lines: [`{${jsString(child.value)}}`] });
    } else {
      // in HTML gli spazi consecutivi valgono uno; il no-break space non è tra questi
      const collapsed = child.value.replace(/[ \t\n\f]+/g, ' ');
      const word = collapsed.replace(/^ | $/g, '');
      // commenti e altri spazi non contano come vicini; ai bordi di un elemento un rientro su più righe non è uno spazio voluto
      let before: Node | undefined;
      let after: Node | undefined;
      for (let k = index - 1; k >= 0 && !before; k--) if (isSolid(kept[k])) before = kept[k];
      for (let k = index + 1; k < kept.length && !after; k++) if (isSolid(kept[k])) after = kept[k];
      const edgeStart = before ? isBlock(before) : parentBlock || /^[ \t\f]*\n/.test(child.value);
      const edgeEnd = after ? isBlock(after) : parentBlock || /\n[ \t\f]*$/.test(child.value);
      if (!word) {
        if (collapsed && !edgeStart && !edgeEnd) space();
        return;
      }
      if (collapsed.startsWith(' ') && !edgeStart) space();
      pieces.push({ kind: 'lines', lines: [textCode(word)] });
      if (collapsed.endsWith(' ') && !edgeEnd) pieces.push({ kind: 'space' });
    }
  });
  return pieces;
}

/** Unisce i pezzi: lo spazio va in coda alla riga precedente come `{" "}`. */
function join(pieces: Piece[]): string[] {
  const lines: string[] = [];
  for (const piece of pieces) {
    if (piece.kind === 'lines') lines.push(...piece.lines);
    else if (lines.length) lines[lines.length - 1] += '{" "}';
    else lines.push('{" "}');
  }
  return lines;
}

function tagName(el: ElementNode, svg: boolean): string {
  const lower = el.tag.toLowerCase();
  if (svg) return SVG_TAGS.get(lower) ?? (el.tag === el.tag.toUpperCase() ? lower : el.tag);
  return lower;
}

function elementLines(el: ElementNode, preserve: boolean, parentSvg: boolean, ctx: Context): string[] {
  const svg = parentSvg || el.tag.toLowerCase() === 'svg';
  const tag = tagName(el, svg);
  if (!/^[A-Za-z][\w-]*$/.test(tag)) {
    ctx.warn('badTag', el.tag);
    return [];
  }
  const attrs = attributes(el, tag, ctx.warn);
  let children = el.children;
  if (tag === 'textarea') {
    // il contenuto diventa defaultValue; il primo a capo dopo il tag non conta
    const value = children.map((c) => (c.kind === 'text' ? c.value : '')).join('').replace(/^\n/, '');
    if (value) attrs.push(attribute('defaultValue', value));
    children = [];
  } else if (tag === 'select') {
    const selected = selectedValues(el);
    if (selected.length) {
      const multiple = el.attrs.some((a) => a.name.toLowerCase() === 'multiple');
      attrs.push(multiple ? `defaultValue={[${selected.map(jsString).join(', ')}]}` : attribute('defaultValue', selected[selected.length - 1]));
    }
  }
  // dopo gli attributi scritti, così chi usa il componente può sovrascriverli
  if (el === ctx.spreadOn) attrs.push('{...props}');
  const open = `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}`;
  if (tag === 'style') {
    const css = children.map((c) => (c.kind === 'text' ? c.value : '')).join('');
    if (!css.trim()) return [`${open} />`];
    const escaped = css.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
    return [`${open}>{\``, ...escaped.trimEnd().replace(/^\n+/, '').split('\n'), `\`}</${tag}>`];
  }
  const keep = preserve || tag === 'pre';
  if (tag === 'pre' && children[0]?.kind === 'text') {
    children = [{ kind: 'text', value: children[0].value.replace(/^\n/, '') }, ...children.slice(1)];
  }
  const inside = childPieces(children, BLOCK.has(tag.toLowerCase()), keep, svg && tag !== 'foreignObject', ctx);
  if (!inside.length) return [`${open} />`];
  const lines = join(inside);
  // un solo testo breve resta sulla stessa riga del tag
  if (lines.length === 1 && children.every((c) => c.kind === 'text') && (open + lines[0]).length <= 90) return [`${open}>${lines[0]}</${tag}>`];
  const pad = ' '.repeat(ctx.options.indent);
  return [`${open}>`, ...lines.map((l) => pad + l), `</${tag}>`];
}

/** Nome di componente valido (PascalCase); «Component» se non resta nulla. */
export function componentName(raw: string): string {
  const name = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('')
    .replace(/^\d+/, '')
    .slice(0, 60);
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Component';
}

export function htmlToJsx(source: string, options: JsxOptions = DEFAULT_OPTIONS): JsxResult {
  const found = new Map<WarningCode, Set<string>>();
  const warn: Warn = (code, name) => {
    const names = found.get(code) ?? new Set<string>();
    if (name && names.size < 10) names.add(name);
    found.set(code, names);
  };
  const ctx: Context = { options, warn };
  const nodes = parseMarkup(source.slice(0, MAX_INPUT_CHARS), warn);
  // i commenti accanto alla radice (tipici degli SVG esportati) non contano
  const roots = nodes.filter(
    (n) => (n.kind === 'element' && n.tag.toLowerCase() !== 'script') || (n.kind === 'text' && /[^ \t\n\f]/.test(n.value)),
  );
  const root = roots.length === 1 && roots[0].kind === 'element' ? roots[0] : undefined;
  if (options.component && options.spreadProps) ctx.spreadOn = root;
  const pieces = childPieces(nodes, true, false, false, ctx);
  const result = (code: string): JsxResult => ({ code, warnings: [...found].map(([c, n]) => ({ code: c, names: [...n].join(', ') })) });
  if (!pieces.length) return result('');

  const pad = ' '.repeat(options.indent);
  // una radice sola vuole un solo elemento: testo, commenti o più elementi stanno in un frammento
  const single = pieces.length === 1 && pieces[0].kind === 'lines' && pieces[0].lines[0].startsWith('<');
  let lines = join(pieces);
  if (!single) lines = ['<>', ...lines.map((l) => pad + l), '</>'];
  if (!options.component) return result(lines.join('\n') + '\n');

  let params = '';
  let header = '';
  if (options.spreadProps && root) {
    const rootTag = tagName(root, root.tag.toLowerCase() === 'svg');
    params = 'props';
    if (options.typescript) {
      // gli elementi personalizzati non hanno un tipo di React
      const type = rootTag === 'svg' ? 'SVGProps<SVGSVGElement>' : rootTag.includes('-') ? 'Record<string, unknown>' : `ComponentPropsWithoutRef<'${rootTag}'>`;
      if (!type.startsWith('Record')) header = `import type { ${type.split('<')[0]} } from 'react';\n\n`;
      params = `props: ${type}`;
    }
  }
  const body = lines.map((l) => pad + pad + l);
  return result(
    `${header}export default function ${componentName(options.name)}(${params}) {\n${pad}return (\n${body.join('\n')}\n${pad});\n}\n`,
  );
}
