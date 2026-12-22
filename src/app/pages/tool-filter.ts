// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { CATEGORIES, ToolCategory, ToolCategoryId, ToolDefinition } from '../tools/tools.registry';
import { SearchItem, ToolSearch } from '../shared/tool-search';

export interface ToolTexts {
  title: string;
  description: string;
}

/** Voce di ricerca di uno strumento: titolo, descrizione e parole chiave in entrambe le lingue. */
export function toolSearchItem(tool: ToolDefinition, texts: ToolTexts): SearchItem {
  return { id: tool.id, ...texts, keywords: `${tool.keywords?.it ?? ''} ${tool.keywords?.en ?? ''}` };
}

export interface ToolGroup {
  category: ToolCategory;
  tools: readonly ToolDefinition[];
}

/** Tool raggruppati per categoria nell'ordine di CATEGORIES (le categorie vuote non compaiono). */
export function groupByCategory(
  tools: readonly ToolDefinition[],
  categories: readonly ToolCategory[] = CATEGORIES,
): ToolGroup[] {
  return categories
    .map((category) => ({ category, tools: tools.filter((t) => t.category === category.id) }))
    .filter((g) => g.tools.length > 0);
}

/** Filtra per categoria (null = tutte) e ricerca, dal più pertinente (senza ricerca resta l'ordine dato). `texts` dà titolo e descrizione nella lingua corrente. */
export function filterTools(
  tools: readonly ToolDefinition[],
  category: ToolCategoryId | null,
  query: string,
  texts: (tool: ToolDefinition) => ToolTexts,
): ToolDefinition[] {
  const pool = category === null ? tools : tools.filter((t) => t.category === category);
  if (!query.trim()) return [...pool];
  // l'indice è su tutti gli strumenti dati: la tolleranza ai refusi non deve dipendere dalla categoria scelta
  const byId = new Map(pool.map((t) => [t.id, t]));
  return new ToolSearch(tools.map((t) => toolSearchItem(t, texts(t))))
    .search(query)
    .flatMap((id) => byId.get(id) ?? []);
}

/** Da slug (?categoria= in italiano, ?category= in inglese; qui si accettano entrambi) a id categoria; null se sconosciuto. */
export function categoryFromSlug(slug: string | null | undefined): ToolCategoryId | null {
  if (!slug) return null;
  const s = slug.trim().toLowerCase();
  return CATEGORIES.find((c) => c.slug === s || c.slugEn === s)?.id ?? null;
}

/** Categoria scelta da un URL: prima ?categoria= o ?category=, poi il fragment. */
export function categoryFromUrl(url: string): ToolCategoryId | null {
  const hashAt = url.indexOf('#');
  const hash = hashAt === -1 ? '' : url.slice(hashAt + 1);
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt);
  const q = beforeHash.indexOf('?');
  const params = q === -1 ? null : new URLSearchParams(beforeHash.slice(q + 1));
  const fromQuery = params?.get('categoria') ?? params?.get('category') ?? null;
  return categoryFromSlug(fromQuery) ?? categoryFromSlug(hash);
}

/** Filtro della home: una categoria, i preferiti dell'utente ('fav') o tutto (null). */
export type HomeFilter = ToolCategoryId | 'fav' | null;

/** Slug del filtro preferiti nell'URL della home (?categoria=preferiti, ?category=favorites). */
export const FAV_FILTER_SLUG = { it: 'preferiti', en: 'favorites' } as const;

/** Come categoryFromUrl, ma riconosce anche il filtro dei preferiti (solo dalla query, non dal fragment). */
export function homeFilterFromUrl(url: string): HomeFilter {
  const cat = categoryFromUrl(url);
  if (cat) return cat;
  const beforeHash = url.split('#')[0];
  const q = beforeHash.indexOf('?');
  if (q === -1) return null;
  const params = new URLSearchParams(beforeHash.slice(q + 1));
  const v = (params.get('categoria') ?? params.get('category') ?? '').trim().toLowerCase();
  return v === FAV_FILTER_SLUG.it || v === FAV_FILTER_SLUG.en ? 'fav' : null;
}
