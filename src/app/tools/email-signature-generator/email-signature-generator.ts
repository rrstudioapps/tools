// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
/** Firma email in HTML a tabelle con stili in linea (quello che i programmi di posta capiscono). Logica pura. */

export const TEMPLATES = ['classic', 'side', 'compact', 'card'] as const;
export type Template = (typeof TEMPLATES)[number];

export const FONTS = {
  arial: 'Arial, Helvetica, sans-serif',
  verdana: 'Verdana, Geneva, sans-serif',
  georgia: "Georgia, 'Times New Roman', serif",
  trebuchet: "'Trebuchet MS', Tahoma, sans-serif",
} as const;
export type Font = keyof typeof FONTS;

/** Limite di Gmail per la firma, in caratteri. */
export const GMAIL_LIMIT = 10_000;
export const DEFAULT_ACCENT = '#1d4ed8';
export const DEFAULT_TEXT = '#1f2937';

export interface Fields {
  name: string;
  role: string;
  company: string;
  phone: string;
  mobile: string;
  email: string;
  website: string;
  address: string;
  linkedin: string;
  image: string;
  note: string;
}

export interface Style {
  template: Template;
  accent: string;
  text: string;
  font: Font;
}

/** Etichette nella lingua scelta. */
export interface Labels {
  phone: string;
  mobile: string;
  email: string;
  website: string;
}

export type UrlField = 'website' | 'linkedin' | 'image';
export type FieldError = UrlField | 'email';

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Indirizzo web http(s); senza schema si assume https. null se non valido. */
export function webUrl(value: string): string | null {
  const v = value.trim();
  if (!v || /\s/.test(v)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(v) && !/^[^/?#:]+:\d+(?:[/?#]|$)/.test(v);
  if (hasScheme && !/^https?:\/\//i.test(v)) return null;
  try {
    const url = new URL(hasScheme ? v : 'https://' + v);
    return url.hostname.includes('.') && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export const isEmail = (v: string): boolean => /^[^\s@<>()"',;:?&#]+@[^\s@<>()"',;:?&#]+\.[^\s@<>()"',;:?&#]+$/.test(v.trim());

/** Numero per il link `tel:`: solo cifre, con l'eventuale + iniziale; «(0)» dopo il prefisso internazionale si toglie. */
export function telHref(value: string): string | null {
  let v = value.trim();
  if (v.startsWith('+')) v = v.replace(/\(\s*0\s*\)/, '');
  const digits = v.replace(/\D/g, '');
  return digits.length >= 3 ? `tel:${v.startsWith('+') ? '+' : ''}${digits}` : null;
}

export function fieldErrors(f: Fields): FieldError[] {
  const out: FieldError[] = [];
  if (f.email.trim() && !isEmail(f.email)) out.push('email');
  for (const key of ['website', 'linkedin'] as const) if (f[key].trim() && !webUrl(f[key])) out.push(key);
  if (f.image.trim() && !imageUrl(f.image)) out.push('image');
  return out;
}

/** L'immagine deve stare a un indirizzo https: in http molti programmi di posta la bloccano. */
export function imageUrl(value: string): string | null {
  const url = webUrl(value);
  return url?.startsWith('https://') ? url : null;
}

export const validColor = (value: string, fallback: string): string => (/^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback);

/** Rapporto di contrasto WCAG di un colore #rrggbb sul bianco. */
export function contrastOnWhite(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

export const isEmpty = (f: Fields): boolean => Object.entries(f).every(([key, v]) => key === 'image' || !v.trim());

interface Item {
  /** Etichetta davanti al valore (vuota per l'indirizzo). */
  label: string;
  value: string;
  href: string | null;
}

function contacts(f: Fields, labels: Labels): Item[] {
  const site = webUrl(f.website);
  const linkedin = webUrl(f.linkedin);
  const email = f.email.trim();
  const all: Item[] = [
    { label: labels.phone, value: f.phone.trim(), href: telHref(f.phone) },
    { label: labels.mobile, value: f.mobile.trim(), href: telHref(f.mobile) },
    { label: labels.email, value: email, href: isEmail(email) ? 'mailto:' + email : null },
    // gli indirizzi non validi non entrano nella firma
    { label: labels.website, value: site ? f.website.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '') : '', href: site },
    { label: '', value: linkedin ? 'LinkedIn' : '', href: linkedin },
    { label: '', value: f.address.trim(), href: null },
  ];
  return all.filter((i) => i.value !== '');
}

export interface Options {
  labels: Labels;
  /** Nell'anteprima l'immagine remota non si carica: al suo posto c'è un riquadro. */
  preview?: boolean;
}

export function signatureHtml(f: Fields, style: Style, options: Options): string {
  const accent = validColor(style.accent, DEFAULT_ACCENT);
  const color = validColor(style.text, DEFAULT_TEXT);
  const base = `font-family:${FONTS[style.font]};font-size:13px;line-height:1.5;color:${color};`;
  const table = (rows: string, extra = ''): string =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;${base}${extra}">${rows}</table>`;
  const row = (html: string, css = ''): string => (html ? `<tr><td style="padding:0;${css}">${html}</td></tr>` : '');
  const e = escapeHtml;

  const link = (i: Item): string =>
    i.href ? `<a href="${e(i.href)}" style="color:${accent};text-decoration:none;">${e(i.value)}</a>` : e(i.value);
  const item = (i: Item): string => (i.label ? `${e(i.label)} ` : '') + link(i);

  const name = f.name.trim() ? `<strong style="font-size:16px;color:${accent};">${e(f.name.trim())}</strong>` : '';
  const jobLine = [f.role, f.company].map((v) => v.trim()).filter(Boolean).map(e).join(' · ');
  const list = contacts(f, options.labels);
  const src = imageUrl(f.image);
  const picture = !src
    ? ''
    : options.preview
      ? `<div style="width:80px;height:80px;border:1px dashed #9ca3af;color:#6b7280;font-size:11px;line-height:80px;text-align:center;">IMG</div>`
      : `<img src="${e(src)}" width="80" alt="${e(f.company.trim() || f.name.trim())}" style="display:block;border:0;width:80px;height:auto;">`;
  const note = f.note.trim()
    ? `<tr><td style="padding:8px 0 0;font-size:11px;color:#6b7280;max-width:480px;">${e(f.note.trim()).replace(/\r?\n/g, '<br>')}</td></tr>`
    : '';

  /** Blocco con l'immagine accanto, se c'è. */
  const beside = (content: string, divider = ''): string =>
    picture || divider
      ? table(
          `<tr>${picture ? `<td style="padding:0 14px 0 0;vertical-align:top;">${picture}</td>` : ''}` +
            `<td style="padding:0;vertical-align:top;${divider}">${content}</td></tr>`,
        )
      : content;

  let body: string;
  switch (style.template) {
    case 'classic':
      body = beside(table(row(name) + row(jobLine) + list.map((i) => row(item(i))).join('')));
      break;
    case 'side': {
      const who = table(row(name) + row(e(f.role.trim())) + row(f.company.trim() && `<strong>${e(f.company.trim())}</strong>`));
      const what = table(list.map((i) => row(item(i))).join(''));
      const two = table(
        `<tr><td style="padding:0 14px 0 0;vertical-align:top;border-right:3px solid ${accent};">${who}</td>` +
          `<td style="padding:0 0 0 14px;vertical-align:top;">${what}</td></tr>`,
      );
      body = beside(two);
      break;
    }
    case 'compact':
      body = beside(table(row([name, jobLine].filter(Boolean).join(' · ')) + row(list.map(item).join(' | '))));
      break;
    case 'card':
      body = table(
        row(beside(table(row(name) + row(jobLine))), `padding:0 0 8px;border-bottom:2px solid ${accent};`) +
          list.map((i, n) => row(item(i), n === 0 ? 'padding:8px 0 0;' : '')).join(''),
      );
      break;
  }
  return table(row(body) + note);
}

/** Versione solo testo, preceduta dal separatore standard «-- » (RFC 3676). */
export function signatureText(f: Fields, labels: Labels): string {
  const lines = [
    f.name.trim(),
    [f.role, f.company].map((v) => v.trim()).filter(Boolean).join(' · '),
    ...contacts(f, labels).map((i) => (i.label ? i.label + ' ' : '') + (i.value === 'LinkedIn' && i.href ? i.href : i.value)),
    f.note.trim(),
  ];
  return ['-- ', ...lines.filter(Boolean)].join('\n');
}

/** Pagina completa attorno alla firma, per l'anteprima e il file da scaricare. */
export function signatureDocument(signature: string, lang: string, title: string): string {
  return `<!doctype html>\n<html lang="${escapeHtml(lang)}">\n<head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>\n` +
    `<body style="margin:16px;background:#ffffff;">\n${signature}\n</body>\n</html>\n`;
}
