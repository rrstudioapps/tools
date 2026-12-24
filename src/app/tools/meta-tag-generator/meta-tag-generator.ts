// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Generazione dei meta tag di una pagina: logica pura, senza Angular. */

export const PAGE_TYPES = ['website', 'article', 'product', 'profile'] as const;
export const CARD_TYPES = ['summary_large_image', 'summary'] as const;
export type PageType = (typeof PAGE_TYPES)[number];
export type CardType = (typeof CARD_TYPES)[number];

/** Lunghezze oltre le quali i motori di ricerca di solito tagliano il testo (indicative). */
export const TITLE_MAX = 60;
export const DESC_MIN = 70;
export const DESC_MAX = 160;

export interface MetaInput {
  title: string;
  description: string;
  url: string;
  siteName: string;
  image: string;
  imageAlt: string;
  type: PageType;
  locale: string;
  card: CardType;
  twitterSite: string;
  index: boolean;
  follow: boolean;
  noarchive: boolean;
  nosnippet: boolean;
  largePreview: boolean;
  themeLight: string;
  themeDark: string;
  basics: boolean;
}

export const EMPTY_META: MetaInput = {
  title: '',
  description: '',
  url: '',
  siteName: '',
  image: '',
  imageAlt: '',
  type: 'website',
  locale: '',
  card: 'summary_large_image',
  twitterSite: '',
  index: true,
  follow: true,
  noarchive: false,
  nosnippet: false,
  largePreview: false,
  themeLight: '',
  themeDark: '',
  basics: true,
};

export type IssueCode =
  | 'titleMissing'
  | 'titleLong'
  | 'descMissing'
  | 'descShort'
  | 'descLong'
  | 'urlInvalid'
  | 'imageInvalid'
  | 'altMissing'
  | 'localeInvalid'
  | 'twitterInvalid'
  | 'themeLightInvalid'
  | 'themeDarkInvalid'
  | 'noindexCanonical';

export interface Issue {
  code: IssueCode;
  level: 'error' | 'warn';
}

/** Spazi e caratteri di controllo (a capo compresi) diventano un solo spazio. */
export function clean(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
}

/** Numero di caratteri visibili (un'emoji fuori dal piano base conta uno). */
export function charCount(text: string): number {
  return [...clean(text)].length;
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Indirizzo assoluto http(s); null se non valido. */
export function absoluteUrl(text: string): URL | null {
  const t = text.trim();
  if (!/^https?:\/\/[^\s]+$/i.test(t)) return null;
  try {
    return new URL(t);
  } catch {
    return null;
  }
}

/** Colore CSS scritto come esadecimale, nome o funzione rgb()/hsl(). */
export function isColor(text: string): boolean {
  const t = text.trim();
  return /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(t) || /^[a-z]{3,30}$/i.test(t) || /^(rgb|hsl)a?\([0-9.,%/\sdeg-]+\)$/i.test(t);
}

/** Formato Open Graph lingua_PAESE (es. it_IT). */
export function isLocale(text: string): boolean {
  return /^[a-z]{2,3}_[A-Z]{2}$/.test(text.trim());
}

/** Nome utente di X con la chiocciola; null se non valido. */
export function twitterHandle(text: string): string | null {
  const m = /^@?([A-Za-z0-9_]{1,15})$/.exec(text.trim());
  return m ? `@${m[1]}` : null;
}

export function robotsContent(m: MetaInput): string {
  const parts = [m.index ? 'index' : 'noindex', m.follow ? 'follow' : 'nofollow'];
  if (m.noarchive) parts.push('noarchive');
  if (m.nosnippet) parts.push('nosnippet');
  if (m.largePreview) parts.push('max-image-preview:large');
  return parts.join(', ');
}

export function checkMeta(m: MetaInput): Issue[] {
  const out: Issue[] = [];
  const add = (code: IssueCode, level: Issue['level']) => out.push({ code, level });
  const title = charCount(m.title);
  const desc = charCount(m.description);
  if (title === 0) add('titleMissing', 'error');
  else if (title > TITLE_MAX) add('titleLong', 'warn');
  if (desc === 0) add('descMissing', 'warn');
  else if (desc < DESC_MIN) add('descShort', 'warn');
  else if (desc > DESC_MAX) add('descLong', 'warn');
  if (m.url.trim() && !absoluteUrl(m.url)) add('urlInvalid', 'error');
  if (m.image.trim() && !absoluteUrl(m.image)) add('imageInvalid', 'error');
  else if (m.image.trim() && !clean(m.imageAlt)) add('altMissing', 'warn');
  if (m.locale.trim() && !isLocale(m.locale)) add('localeInvalid', 'error');
  if (m.twitterSite.trim() && !twitterHandle(m.twitterSite)) add('twitterInvalid', 'error');
  if (m.themeLight.trim() && !isColor(m.themeLight)) add('themeLightInvalid', 'error');
  if (m.themeDark.trim() && !isColor(m.themeDark)) add('themeDarkInvalid', 'error');
  if (!m.index && m.url.trim()) add('noindexCanonical', 'warn');
  return out;
}

/** Il blocco da incollare dentro <head>: i valori vuoti o non validi si saltano. */
export function buildMetaTags(m: MetaInput): string {
  const lines: string[] = [];
  const meta = (attr: 'name' | 'property', key: string, value: string) => {
    if (value) lines.push(`<meta ${attr}="${key}" content="${escapeHtml(value)}">`);
  };
  const title = clean(m.title);
  const desc = clean(m.description);
  const url = absoluteUrl(m.url) ? m.url.trim() : '';
  const image = absoluteUrl(m.image) ? m.image.trim() : '';
  const alt = image ? clean(m.imageAlt) : '';

  if (m.basics) lines.push('<meta charset="utf-8">', '<meta name="viewport" content="width=device-width, initial-scale=1">');
  if (title) lines.push(`<title>${escapeHtml(title)}</title>`);
  meta('name', 'description', desc);
  if (url) lines.push(`<link rel="canonical" href="${escapeHtml(url)}">`);
  meta('name', 'robots', robotsContent(m));

  const light = isColor(m.themeLight) ? m.themeLight.trim() : '';
  const dark = isColor(m.themeDark) ? m.themeDark.trim() : '';
  if (light && dark) {
    lines.push(
      `<meta name="theme-color" media="(prefers-color-scheme: light)" content="${escapeHtml(light)}">`,
      `<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${escapeHtml(dark)}">`,
    );
  } else meta('name', 'theme-color', light || dark);

  meta('property', 'og:type', m.type);
  meta('property', 'og:title', title);
  meta('property', 'og:description', desc);
  meta('property', 'og:url', url);
  meta('property', 'og:site_name', clean(m.siteName));
  meta('property', 'og:locale', isLocale(m.locale) ? m.locale.trim() : '');
  meta('property', 'og:image', image);
  meta('property', 'og:image:alt', alt);

  meta('name', 'twitter:card', m.card);
  meta('name', 'twitter:site', twitterHandle(m.twitterSite) ?? '');
  meta('name', 'twitter:title', title);
  meta('name', 'twitter:description', desc);
  meta('name', 'twitter:image', image);
  meta('name', 'twitter:image:alt', alt);
  return lines.join('\n') + '\n';
}

/** Taglia il testo a `max` caratteri aggiungendo i puntini (per l'anteprima). */
export function truncate(text: string, max: number): string {
  const chars = [...clean(text)];
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('').trimEnd()}…`;
}
