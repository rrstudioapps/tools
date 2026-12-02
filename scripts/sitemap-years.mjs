// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
//
// Aggiunge alla sitemap della build le pagine per anno degli strumenti con `yearPages` nel registry (oggi «Ponti e
// festività»): gli anni si leggono dalle pagine che il prerender ha davvero prodotto in dist, quindi un anno nuovo
// compare nella sitemap con la sola build e nessun anno è scritto a mano. public/sitemap.xml (generata dal registry)
// resta senza anni; è dist/…/sitemap.xml a averli.
//
// Uso: node scripts/sitemap-years.mjs [--src <cartella>]   (predefinita: dist/rrstudio-tools/browser)

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SITE = 'https://tools.rrstudio.app';

/** Slug degli strumenti con pagine per anno, letti dal registry (voci con `yearPages: true`). */
export function yearlyTools(registrySource) {
  const body = registrySource.slice(registrySource.indexOf('export const TOOLS'));
  return [...body.matchAll(/\n {2}\{\n([\s\S]*?)\n {2}\},/g)]
    .filter((m) => /\n {4}yearPages: true,/.test(m[1]))
    .map((m) => /\n {4}path: '([^']+)'/.exec(m[1])?.[1])
    .filter(Boolean);
}

/** Anni (numeri, in ordine) delle cartelle `<dir>/<slug>/AAAA` che contengono una pagina prerenderizzata. */
export function prerenderedYears(srcDir, slug, lang) {
  const base = join(srcDir, lang === 'en' ? 'en' : '', slug);
  if (!existsSync(base)) return [];
  return readdirSync(base, { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^\d{4}$/.test(e.name) && existsSync(join(base, e.name, 'index.html')))
    .map((e) => Number(e.name))
    .sort((a, b) => a - b);
}

/** Blocchi <url> per gli anni dati: it ed en, con i link alternate come le altre pagine. */
export function yearUrlBlocks(slug, years, lastmod) {
  const out = [];
  for (const y of years) {
    const it = `${SITE}/${slug}/${y}`;
    const en = `${SITE}/en/${slug}/${y}`;
    const alts = [
      `    <xhtml:link rel="alternate" hreflang="it" href="${it}"/>`,
      `    <xhtml:link rel="alternate" hreflang="en" href="${en}"/>`,
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${en}"/>`,
    ].join('\n');
    for (const loc of [it, en]) out.push(`  <url>\n    <loc>${loc}</loc>\n    <lastmod>${lastmod}</lastmod>\n${alts}\n  </url>`);
  }
  return out;
}

/** Sitemap con le pagine per anno aggiunte in fondo; lastmod = quello della pagina indice dello strumento. Idempotente. */
export function addYearPages(xml, slug, years) {
  const index = new RegExp(`<loc>${SITE}/${slug}</loc>\\s*<lastmod>([^<]+)</lastmod>`).exec(xml);
  if (!index) throw new Error(`pagina indice di ${slug} non trovata nella sitemap`);
  const fresh = yearUrlBlocks(slug, years, index[1]).filter((b) => !xml.includes(b.split('\n')[1]));
  return fresh.length ? xml.replace('</urlset>', fresh.join('\n') + '\n</urlset>') : xml;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const i = process.argv.indexOf('--src');
  const src = resolve(i >= 0 ? process.argv[i + 1] : 'dist/rrstudio-tools/browser');
  const file = join(src, 'sitemap.xml');
  let xml = readFileSync(file, 'utf8');
  const registry = readFileSync('src/app/tools/tools.registry.ts', 'utf8');
  let added = 0;
  for (const slug of yearlyTools(registry)) {
    const it = prerenderedYears(src, slug, 'it');
    const en = prerenderedYears(src, slug, 'en');
    if (!it.length || it.join() !== en.join()) {
      console.error(`sitemap-years: pagine per anno di ${slug} mancanti o diverse tra it [${it}] ed en [${en}]`);
      process.exit(1);
    }
    xml = addYearPages(xml, slug, it);
    added += it.length * 2;
  }
  writeFileSync(file, xml);
  console.log(`sitemap-years: ${added} indirizzi per anno nella sitemap`);
}
