// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { CHANGELOG } from '../changelog';
import { SITE_URL } from '../links';
import { TOOLS } from '../../tools/tools.registry';

/**
 * Lingua e indirizzi. La lingua di una pagina la decide l'URL: la radice è italiana,
 * le versioni inglesi stanno sotto `/en/` (stesso slug: `/pdf-tools` ↔ `/en/pdf-tools`).
 */
export type Lang = 'it' | 'en';
export const LANGS: readonly Lang[] = ['it', 'en'];
export const EN_PREFIX = 'en';

/** Pagine informative statiche (non sono strumenti): esistono in entrambe le lingue, senza voce nel registry. */
export const STATIC_PAGES: readonly string[] = ['privacy', 'tutorial'];

/**
 * Pagina personale dei preferiti: slug diverso per lingua (/preferiti, /en/favorites), noindex,
 * fuori da sitemap, hreflang e immagini social.
 */
export const FAVORITES_SLUG: Record<Lang, string> = { it: 'preferiti', en: 'favorites' };

export const isFavoritesSlug = (slug: string): boolean => slug === FAVORITES_SLUG.it || slug === FAVORITES_SLUG.en;

/**
 * Pagina di ricezione dei contenuti condivisi dal sistema (Web Share Target) e dei file aperti con l'app
 * (/condividi, /en/share): noindex, fuori da sitemap e hreflang. Il POST arriva sempre a /condividi/ (manifest).
 */
export const SHARE_SLUG: Record<Lang, string> = { it: 'condividi', en: 'share' };

export const isShareSlug = (slug: string): boolean => slug === SHARE_SLUG.it || slug === SHARE_SLUG.en;

/**
 * Pagina "Novità" (/novita, /en/changelog): indicizzata, in sitemap con hreflang tra i due slug diversi,
 * senza immagine social dedicata (usa quella generica).
 */
export const CHANGELOG_SLUG: Record<Lang, string> = { it: 'novita', en: 'changelog' };

export const isChangelogSlug = (slug: string): boolean => slug === CHANGELOG_SLUG.it || slug === CHANGELOG_SLUG.en;

/**
 * Pagina «non trovata»: prerenderizzata a questi indirizzi solo per diventare `404.html` (scripts/cloudflare-pages.mjs);
 * nel browser la mostra la route `**` a qualunque indirizzo sconosciuto. noindex, fuori da sitemap e hreflang.
 */
export const NOT_FOUND_SLUG: Record<Lang, string> = { it: 'pagina-non-trovata', en: 'page-not-found' };

export interface Alternate {
  hreflang: string;
  href: string;
}

function segments(path: string): string[] {
  return path.split(/[?#]/)[0].split('/').filter(Boolean);
}

/** Lingua di un percorso: `en` se inizia con il segmento `en`, altrimenti `it`. */
export function langFromPath(path: string): Lang {
  return segments(path)[0] === EN_PREFIX ? 'en' : 'it';
}

/** Slug senza prefisso di lingua né slash ('' = home). */
export function slugFromPath(path: string): string {
  const s = segments(path);
  if (s[0] === EN_PREFIX) s.shift();
  return s.join('/');
}

/** Percorso per il router (link interni): '/', '/pdf-tools', '/en', '/en/pdf-tools'. */
export function routePath(slug: string, lang: Lang): string {
  const base = lang === 'en' ? `/${EN_PREFIX}` : '';
  return slug ? `${base}/${slug}` : base || '/';
}

/** URL pubblico assoluto (canonical, og:url, sitemap): la home inglese è `/en/`. */
export function publicUrl(slug: string, lang: Lang): string {
  if (lang === 'it') return `${SITE_URL}/${slug}`;
  return `${SITE_URL}/${EN_PREFIX}/${slug}`;
}

/**
 * Slug dello strumento a cui appartiene una pagina: lo slug stesso oppure, per gli strumenti con pagine per anno
 * (`yearPages`), quello senza l'anno finale (`ponti-e-festivita/2027` → `ponti-e-festivita`).
 */
export function toolPathOf(slug: string): string {
  const m = /^(.+)\/\d{4}$/.exec(slug);
  return m && TOOLS.some((t) => t.yearPages && t.path === m[1]) ? m[1] : slug;
}

/** Vero se la pagina esiste nella lingua data (la home, le pagine statiche e ogni strumento esistono in entrambe). */
export function hasLang(slug: string, lang: Lang): boolean {
  if (slug === '' || STATIC_PAGES.includes(slug)) return true;
  const tool = TOOLS.find((t) => t.path === toolPathOf(slug));
  if (!tool) return false;
  return LANGS.includes(lang);
}

/** Vero se esiste un'immagine social dedicata (home e pagine statiche usano quella generica). */
export function hasOgImage(slug: string, lang: Lang): boolean {
  return slug !== '' && !STATIC_PAGES.includes(slug) && !isChangelogSlug(slug) && hasLang(slug, lang);
}

/** Percorso della stessa pagina nell'altra lingua (la home, se la pagina non esiste). */
export function alternatePath(path: string, target: Lang): string | null {
  const slug = slugFromPath(path);
  if (isFavoritesSlug(slug)) return routePath(FAVORITES_SLUG[target], target);
  if (isShareSlug(slug)) return routePath(SHARE_SLUG[target], target);
  if (isChangelogSlug(slug)) return routePath(CHANGELOG_SLUG[target], target);
  // indirizzo sconosciuto: nell'altra lingua si va alla home
  return routePath(hasLang(slug, target) ? slug : '', target);
}

/**
 * Link hreflang di una pagina: it, en e x-default se esistono entrambe, solo it altrimenti.
 * x-default è l'inglese, tranne per gli strumenti della categoria `italy` (pubblico italiano: chi cerca «lire in euro»
 * con il browser in un'altra lingua deve trovare la pagina italiana).
 */
export function hreflangLinks(slug: string): Alternate[] {
  if (isChangelogSlug(slug)) {
    const en = publicUrl(CHANGELOG_SLUG.en, 'en');
    return [
      { hreflang: 'it', href: publicUrl(CHANGELOG_SLUG.it, 'it') },
      { hreflang: 'en', href: en },
      { hreflang: 'x-default', href: en },
    ];
  }
  const it: Alternate = { hreflang: 'it', href: publicUrl(slug, 'it') };
  if (!hasLang(slug, 'en')) return [it];
  const en = publicUrl(slug, 'en');
  const italiano = TOOLS.find((t) => t.path === toolPathOf(slug))?.category === 'italy';
  return [it, { hreflang: 'en', href: en }, { hreflang: 'x-default', href: italiano ? it.href : en }];
}

/** Slug di tutte le pagine italiane (home inclusa), nell'ordine del registry. */
export function allSlugs(): string[] {
  return ['', ...TOOLS.map((t) => t.path), ...STATIC_PAGES];
}

/** Giorno della prima uscita: ultima data nota di una pagina che le Novità non nominano mai. */
const FIRST_RELEASE = '2026-11-15';
/** Ultimo aggiornamento dell'informativa sulla privacy (stesso giorno scritto nella pagina). */
const PRIVACY_UPDATED = '2026-11-24';

/**
 * Data (AAAA-MM-GG) dell'ultima modifica nota di una pagina, ricavata dalle Novità: per uno strumento l'ultima voce che lo
 * nomina, per home e Novità la voce più recente. Non è l'ora di una commit: serve solo come `lastmod` della sitemap.
 */
export function lastModified(slug: string): string {
  const newest = CHANGELOG[0].date;
  if (slug === '' || isChangelogSlug(slug)) return newest;
  if (slug === 'privacy') return PRIVACY_UPDATED;
  const tool = TOOLS.find((t) => t.path === slug);
  if (!tool) return newest;
  const hit = CHANGELOG.find((v) => v.entries.some((e) => e.toolIds?.includes(tool.id)));
  return hit?.date ?? FIRST_RELEASE;
}

/** Sitemap completa: ogni URL italiana e inglese, con i link xhtml:link alternate. */
export function buildSitemap(): string {
  const entries: string[] = [];
  for (const slug of allSlugs()) {
    for (const lang of LANGS) {
      const alts = hreflangLinks(slug)
        .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>`)
        .join('\n');
      entries.push(`  <url>\n    <loc>${publicUrl(slug, lang)}</loc>\n    <lastmod>${lastModified(slug)}</lastmod>\n${alts}\n  </url>`);
    }
  }
  // Novità: slug diverso per lingua, stessi link alternate su entrambe le URL
  const alts = hreflangLinks(CHANGELOG_SLUG.it)
    .map((a) => `    <xhtml:link rel="alternate" hreflang="${a.hreflang}" href="${a.href}"/>`)
    .join('\n');
  for (const lang of LANGS) {
    entries.push(`  <url>\n    <loc>${publicUrl(CHANGELOG_SLUG[lang], lang)}</loc>\n    <lastmod>${lastModified(CHANGELOG_SLUG.it)}</lastmod>\n${alts}\n  </url>`);
  }
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<!-- SPDX-License-Identifier: AGPL-3.0-or-later · © 2026 rrstudio — rrstudio tools -->\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    entries.join('\n') +
    '\n</urlset>\n'
  );
}
