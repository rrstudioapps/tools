// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { RenderMode, ServerRoute } from '@angular/ssr';
import { isoDay } from './core/changelog.logic';
import { pageYears, yearOfIso } from './tools/ponti-e-festivita/ponti-e-festivita';

/**
 * Pagine per anno di «Ponti e festività»: gli anni vengono dalla data della build (lo stesso giorno che il prerender
 * dà a `BuildDay`), quindi un anno nuovo arriva con la sola build, senza anni scritti nel codice.
 */
const yearParams = async (): Promise<Record<string, string>[]> =>
  pageYears(yearOfIso(isoDay(Date.now()))).map((y) => ({ anno: String(y) }));

export const serverRoutes: ServerRoute[] = [
  { path: 'ponti-e-festivita/:anno', renderMode: RenderMode.Prerender, getPrerenderParams: yearParams },
  { path: 'en/ponti-e-festivita/:anno', renderMode: RenderMode.Prerender, getPrerenderParams: yearParams },
  {
    path: '**',
    renderMode: RenderMode.Prerender,
  },
];
