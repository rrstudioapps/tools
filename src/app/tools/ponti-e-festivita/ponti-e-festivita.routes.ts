// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { BuildDay } from '../../core/build-day';
import { langFromPath, routePath } from '../../core/i18n/lang-routing';
import { pageYears, yearOfIso } from './ponti-e-festivita';

/** Slug dello strumento (lo stesso del registry). */
export const PONTI_E_FESTIVITA_PATH = 'ponti-e-festivita';

/** Anni con pagina: dall'anno della build (giorno fissato dal prerender) in avanti, vedi `pageYears`. */
export function availableYears(buildDay: string): number[] {
  return pageYears(yearOfIso(buildDay));
}

/** Un anno senza pagina (o non numerico) porta all'indice dello strumento, nella lingua della pagina. */
const yearGuard: CanActivateFn = (route, state) => {
  const router = inject(Router);
  const year = Number(route.paramMap.get('anno'));
  if (/^\d{4}$/.test(route.paramMap.get('anno') ?? '') && availableYears(inject(BuildDay).day).includes(year)) return true;
  return router.parseUrl(routePath(PONTI_E_FESTIVITA_PATH, langFromPath(state.url)));
};

/**
 * Route dello strumento: `''` = pagina dell'anno in corso (senza clic), `:anno` = pagina dell'anno (prerenderizzata per ogni anno
 * disponibile, vedi app.routes.server.ts). I dati SEO dell'anno sostituiscono quelli dello strumento.
 */
export const PONTI_E_FESTIVITA_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./ponti-e-festivita-anno.page').then((m) => m.PontiEFestivitaAnnoPage),
  },
  {
    path: ':anno',
    canActivate: [yearGuard],
    loadComponent: () => import('./ponti-e-festivita-anno.page').then((m) => m.PontiEFestivitaAnnoPage),
    data: { seo: { titleKey: 'seo.pf.year.title', descriptionKey: 'seo.pf.year.desc' } },
  },
];
