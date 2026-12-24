// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Corpo HTML di un messaggio → documento innocuo per un iframe `sandbox=""`. Tre difese indipendenti:
// 1. il sandbox (niente script, moduli, finestre, stessa origine); 2. la CSP del documento (nessuna risorsa remota);
// 3. questa ricostruzione da elenco di ciò che è ammesso: la CSP non ferma la navigazione (meta refresh, link),
//    né dns-prefetch e preconnect, quindi quei tag e gli indirizzi dei link non devono proprio arrivare nell'iframe.
// Da usare solo nel browser (DOMParser).

export const FRAME_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";
export const MAX_HTML_CHARS = 2 * 1024 * 1024;
const MAX_LINKS = 200;
const MAX_NESTING = 256;
/** Limite di ciò che le immagini incorporate possono aggiungere (la stessa immagine può essere richiamata mille volte). */
const MAX_INLINE_CHARS = 30 * 1024 * 1024;

export interface SafeLink {
  text: string;
  url: string;
}

export interface SafeHtmlResult {
  document: string;
  /** Risorse remote che il messaggio avrebbe caricato. */
  blocked: number;
  links: SafeLink[];
}

const ALLOWED = new Set(
  ('a abbr acronym address area article aside b bdi bdo big blockquote br caption center cite code col colgroup dd del details dfn dir div dl dt em ' +
    'figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i img ins kbd li main mark menu nav ol p pre q s samp section small span strike ' +
    'strong sub summary sup table tbody td tfoot th thead tr tt u ul var wbr').split(' '),
);
/** Elementi eliminati insieme al loro contenuto (gli altri sconosciuti si aprono e il testo resta). */
const DROPPED = new Set(
  'script style iframe frame frameset object embed applet svg math noscript noframes template meta link base title input button select textarea video audio source track canvas head'.split(' '),
);
const VOID = new Set(['br', 'col', 'hr', 'img', 'wbr', 'area']);
const ATTRIBUTES = new Set(
  'style class id align valign bgcolor color width height border cellpadding cellspacing colspan rowspan dir lang alt title face size start type nowrap hspace vspace'.split(' '),
);

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const isRemote = (url: string) => /^\s*(?:https?:|ftp:|\/\/|\\\\)/i.test(url);

export function sanitizeEmailHtml(html: string, inlineImages: ReadonlyMap<string, string>): SafeHtmlResult {
  let blocked = 0;
  let inlineBudget = MAX_INLINE_CHARS;
  const links: SafeLink[] = [];

  const cleanCss = (css: string): string =>
    css
      .replace(/@import\b[^;{}]*(;|$)/gi, (m) => {
        if (/(https?:|\/\/)/i.test(m)) blocked++;
        return '';
      })
      .replace(/url\(([^()"']*|\s*"[^"]*"\s*|\s*'[^']*'\s*)\)/gi, (m, raw: string) => {
        const url = raw.trim().replace(/^["']|["']$/g, '').trim();
        if (/^data:image\//i.test(url)) return m;
        if (isRemote(url)) blocked++;
        return 'none';
      });

  const attributes = (el: Element): string => {
    let out = '';
    for (const a of Array.from(el.attributes)) {
      const name = a.name.toLowerCase();
      if (name === 'background') {
        if (isRemote(a.value)) blocked++;
        continue;
      }
      if (!ATTRIBUTES.has(name)) continue;
      out += ` ${name}="${escapeHtml(name === 'style' ? cleanCss(a.value) : a.value)}"`;
    }
    return out;
  };

  const image = (el: Element): string => {
    const src = (el.getAttribute('src') ?? '').trim();
    let data = '';
    if (/^cid:/i.test(src)) {
      let id = src.slice(4);
      try {
        id = decodeURIComponent(id);
      } catch {
        /* identificativo con un «%» isolato: si usa così com'è */
      }
      data = inlineImages.get(id) ?? '';
    } else if (/^data:image\/(png|jpe?g|gif|webp|bmp)[;,]/i.test(src)) data = src;
    else if (isRemote(src)) blocked++;
    const srcset = el.getAttribute('srcset') ?? '';
    if (/(https?:|\/\/)/i.test(srcset) && !isRemote(src)) blocked++;
    if (data.length > inlineBudget) data = '';
    inlineBudget -= data.length;
    return `<img${data ? ` src="${escapeHtml(data)}"` : ''}${attributes(el)}>`;
  };

  const render = (node: Node, depth: number): string => {
    if (node.nodeType === 3) return escapeHtml(node.nodeValue ?? '');
    if (node.nodeType !== 1) return ''; // commenti e simili
    const el = node as Element;
    const tag = el.localName.toLowerCase();
    if (DROPPED.has(tag)) {
      const url = el.getAttribute('src') || el.getAttribute('poster') || el.getAttribute('data') || (tag === 'link' && /stylesheet/i.test(el.getAttribute('rel') ?? '') ? el.getAttribute('href') : '');
      if (url && isRemote(url)) blocked++;
      return '';
    }
    if (depth > MAX_NESTING) return escapeHtml(el.textContent ?? '');
    const children = () => Array.from(el.childNodes, (c) => render(c, depth + 1)).join('');
    if (!ALLOWED.has(tag)) return children();
    if (tag === 'img') return image(el);
    let extra = '';
    if (tag === 'a' || tag === 'area') {
      const url = (el.getAttribute('href') ?? '').trim();
      if (url && !url.startsWith('#')) {
        if (links.length < MAX_LINKS) links.push({ text: (el.textContent || el.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 200), url: url.slice(0, 2000) });
        extra = ` data-link title="${escapeHtml(url.slice(0, 500))}"`;
      }
    }
    const attrs = extra ? attributes(el).replace(/ title="[^"]*"/, '') + extra : attributes(el);
    return VOID.has(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs}>${children()}</${tag}>`;
  };

  const parsed = new DOMParser().parseFromString(html.slice(0, MAX_HTML_CHARS), 'text/html');
  for (const el of Array.from(parsed.querySelectorAll('link, meta[http-equiv="refresh" i]'))) {
    const url = el.getAttribute('href') || el.getAttribute('content') || '';
    if (/(https?:|\/\/)/i.test(url)) blocked++;
    el.removeAttribute('href');
  }
  const styles = Array.from(parsed.querySelectorAll('style'), (s) => cleanCss(s.textContent ?? '').replace(/<\//g, '<\\/')).join('\n');
  const body = parsed.body;
  let bodyAttrs = '';
  let content = '';
  if (body) {
    bodyAttrs = attributes(body);
    content = Array.from(body.childNodes, (c) => render(c, 0)).join('');
  }
  const document =
    '<!doctype html><html><head><meta charset="utf-8">' +
    `<meta http-equiv="Content-Security-Policy" content="${FRAME_CSP}">` +
    '<meta name="referrer" content="no-referrer">' +
    '<style>html{background:#fff;color:#111;color-scheme:light}body{margin:12px;font-family:sans-serif;overflow-wrap:anywhere}img{max-width:100%}a[data-link]{color:#0645ad;text-decoration:underline}</style>' +
    `<style>${styles}</style></head><body${bodyAttrs}>${content}</body></html>`;
  return { document, blocked, links };
}
