// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
// Badge SVG «etichetta | valore»: logica pura. La misura del testo arriva da fuori (canvas nel browser).

export const MAX_TEXT = 100;
export const MAX_PATH = 4000;
export const DEFAULT_LABEL_BG = '#555555';
export const DEFAULT_VALUE_BG = '#1f6f43';
export const FONT_FAMILY = 'Verdana, DejaVu Sans, Geneva, sans-serif';
export const STYLES = ['flat', 'rounded', 'large'] as const;
export type BadgeStyle = (typeof STYLES)[number];

/** Larghezza in px di un testo alla dimensione data. */
export type Measure = (text: string, fontSize: number, bold: boolean) => number;

interface Metrics {
  height: number;
  font: number;
  padX: number;
  icon: number;
  gap: number;
  radius: number;
  bold: boolean;
  upper: boolean;
}

export const METRICS: Record<BadgeStyle, Metrics> = {
  flat: { height: 20, font: 11, padX: 6, icon: 14, gap: 4, radius: 0, bold: false, upper: false },
  rounded: { height: 20, font: 11, padX: 8, icon: 14, gap: 4, radius: 10, bold: false, upper: false },
  large: { height: 28, font: 12, padX: 12, icon: 16, gap: 6, radius: 4, bold: true, upper: true },
};

/** Stima deterministica (senza canvas): larghezze relative ispirate a Verdana. */
export const fallbackMeasure: Measure = (text, fontSize, bold) => {
  let em = 0;
  for (const c of text) {
    if ("iIl.,:;'|!".includes(c)) em += 0.36;
    else if (c === ' ') em += 0.35;
    else if ('fjrt()[]-/\\"'.includes(c)) em += 0.44;
    else if ('mwMW@%'.includes(c)) em += 0.98;
    else if (c >= '0' && c <= '9') em += 0.64;
    else if (c >= 'A' && c <= 'Z') em += 0.72;
    else if (c.codePointAt(0)! >= 0x2e80) em += 1.05;
    else em += 0.6;
  }
  return em * fontSize * (bold ? 1.12 : 1);
};

/** `#rgb`, `#rrggbb` (anche senza cancelletto) → `#rrggbb` minuscolo, oppure null. */
export function parseColor(input: string): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return '#' + (h.length === 3 ? [...h].map((c) => c + c).join('') : h);
}

/** Luminanza relativa (WCAG 2.x) di un colore `#rrggbb`. */
export function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Bianco o nero, quello con più contrasto sullo sfondo (uno dei due supera sempre 4,5:1). */
export function textColor(background: string): { color: '#ffffff' | '#000000'; ratio: number } {
  const white = contrast(background, '#ffffff');
  const black = contrast(background, '#000000');
  return white >= black ? { color: '#ffffff', ratio: white } : { color: '#000000', ratio: black };
}

/** Testo su una riga, senza caratteri che XML 1.0 non ammette. */
export function cleanText(text: string): string {
  return text
    .replace(/[\t\r\n]+/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\ufffe\uffff]|\p{Surrogate}/gu, '');
}

export function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/**
 * Attributo `d` di un path SVG. Accetta anche un frammento con un solo `d="…"` (per esempio un `<path>` copiato).
 * Restituisce '' se non c'è icona e null se il testo non è un path.
 */
export function parseIconPath(input: string): string | null {
  let s = input.trim();
  if (!s) return '';
  if (s.includes('<') || /(^|\s)d\s*=/.test(s)) {
    const found = [...s.matchAll(/(?:^|\s)d\s*=\s*(?:"([^"]*)"|'([^']*)')/g)];
    if (found.length !== 1) return null;
    s = (found[0][1] ?? found[0][2]).trim();
  }
  if (s.length > MAX_PATH || !/^[Mm][MmZzLlHhVvCcSsQqTtAaEe0-9\s,.+-]*$/.test(s)) return null;
  return s.replace(/\s+/g, ' ');
}

export interface BadgeInput {
  label: string;
  value: string;
  labelBg: string;
  valueBg: string;
  style: BadgeStyle;
  icon: string;
  /** Lato del viewBox in cui è disegnato il path dell'icona. */
  iconBox: string;
}

export type BadgeError = 'value' | 'long' | 'labelBg' | 'valueBg' | 'icon' | 'iconBox';

export interface Badge {
  svg: string;
  width: number;
  height: number;
  alt: string;
  labelText: { color: string; ratio: number } | null;
  valueText: { color: string; ratio: number };
}

export type BadgeResult = { ok: true; badge: Badge } | { ok: false; errors: BadgeError[] };

function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

export function buildBadge(input: BadgeInput, measure: Measure = fallbackMeasure): BadgeResult {
  const m = METRICS[input.style];
  const errors: BadgeError[] = [];
  const label = cleanText(input.label).trim();
  const value = cleanText(input.value).trim();
  if (!value) errors.push('value');
  if (label.length > MAX_TEXT || value.length > MAX_TEXT) errors.push('long');
  const labelBg = parseColor(input.labelBg);
  const valueBg = parseColor(input.valueBg);
  if (!labelBg) errors.push('labelBg');
  if (!valueBg) errors.push('valueBg');
  const icon = parseIconPath(input.icon);
  if (icon === null) errors.push('icon');
  const box = Number(input.iconBox.trim().replace(',', '.'));
  if (icon && !(box > 0 && box <= 10000)) errors.push('iconBox');
  if (errors.length || !labelBg || !valueBg || icon === null) return { ok: false, errors };

  const shown = (t: string) => (m.upper ? t.toUpperCase() : t);
  const size = (t: string) => (t ? Math.ceil(measure(shown(t), m.font, m.bold)) : 0);
  const labelW = size(label);
  const valueW = size(value);
  const iconSpace = icon ? m.icon + (label ? m.gap : 0) : 0;
  const left = label || icon ? m.padX * 2 + iconSpace + labelW : 0;
  const right = m.padX * 2 + valueW;
  const width = left + right;
  const { height } = m;
  const alt = label ? `${label}: ${value}` : value;
  const labelText = textColor(labelBg);
  const valueText = textColor(valueBg);
  const baseline = Math.round(height / 2 + m.font * 0.36);
  const weight = m.bold ? ' font-weight="bold"' : '';
  const text = (t: string, x: number, w: number, color: string) =>
    `<text x="${x}" y="${baseline}" fill="${color}" textLength="${w}" lengthAdjust="spacingAndGlyphs">${escapeXml(shown(t))}</text>`;

  const rects =
    (left ? `<rect width="${left}" height="${height}" fill="${labelBg}"/>` : '') +
    `<rect x="${left}" width="${right}" height="${height}" fill="${valueBg}"/>`;
  const radius = Math.min(m.radius, height / 2);
  const clipId = 'c' + shortHash(`${width} ${height} ${radius}`);
  const background = radius
    ? `<clipPath id="${clipId}"><rect width="${width}" height="${height}" rx="${radius}"/></clipPath><g clip-path="url(#${clipId})">${rects}</g>`
    : rects;
  const iconSvg = icon
    ? `<svg x="${m.padX}" y="${(height - m.icon) / 2}" width="${m.icon}" height="${m.icon}" viewBox="0 0 ${box} ${box}"><path fill="${labelText.color}" d="${icon}"/></svg>`
    : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(alt)}">` +
    `<title>${escapeXml(alt)}</title>` +
    background +
    iconSvg +
    `<g font-family="${FONT_FAMILY}" font-size="${m.font}"${weight}>` +
    (label ? text(label, m.padX + iconSpace, labelW, labelText.color) : '') +
    text(value, left + m.padX, valueW, valueText.color) +
    '</g></svg>';
  return { ok: true, badge: { svg, width, height, alt, labelText: left ? labelText : null, valueText } };
}

/** Nome del file scaricato, ricavato dai testi. */
export function badgeFileName(label: string, value: string): string {
  const slug = `${label} ${value}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
  return slug ? `badge-${slug}.svg` : 'badge.svg';
}

/** Un indirizzo per Markdown/HTML: http, https, mailto oppure un percorso relativo. */
export function isSafeUrl(url: string): boolean {
  const s = url.trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(s)) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(s);
  return !scheme || ['http', 'https', 'mailto'].includes(scheme[1].toLowerCase());
}

function markdownUrl(url: string): string {
  return url.trim().replace(/[\s()<>]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
}

export function markdownSnippet(alt: string, src: string, link: string): string {
  const safeAlt = alt.replace(/[\\[\]`*_<>]/g, '\\$&');
  const image = `![${safeAlt}](${markdownUrl(src)})`;
  return link.trim() ? `[${image}](${markdownUrl(link)})` : image;
}

export function htmlSnippet(badge: Pick<Badge, 'alt' | 'width' | 'height'>, src: string, link: string): string {
  const image = `<img src="${escapeXml(src.trim())}" alt="${escapeXml(badge.alt)}" width="${badge.width}" height="${badge.height}">`;
  return link.trim() ? `<a href="${escapeXml(link.trim())}">${image}</a>` : image;
}
