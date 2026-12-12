// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { DestroyRef, Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

/** Elementi degli elenchi che compaiono allo scorrimento: intestazioni delle categorie e schede degli strumenti. */
const SELECTOR = '.cat-head, .tools-grid > *';

/**
 * Comparsa allo scorrimento (classi `.rv` / `.in` in styles.scss). Si applica solo agli elementi ancora sotto la piega
 * dopo ogni navigazione, così quello che si vede all'apertura (e l'LCP) non cambia; niente con «riduci movimento» o
 * senza IntersectionObserver. Solo nel browser: `init()` si chiama da afterNextRender.
 */
@Injectable({ providedIn: 'root' })
export class RevealService {
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private observer?: IntersectionObserver;

  init(): void {
    if (
      typeof IntersectionObserver === 'undefined' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      return;
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          e.target.classList.add('in');
          this.observer?.unobserve(e.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    this.scan();
    const sub = this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd))
      .subscribe(() => requestAnimationFrame(() => requestAnimationFrame(() => this.scan())));
    this.destroyRef.onDestroy(() => {
      sub.unsubscribe();
      this.observer?.disconnect();
    });
  }

  private scan(): void {
    const fold = innerHeight;
    this.observer?.disconnect();
    document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
      if (el.classList.contains('in') || el.getBoundingClientRect().top < fold) return;
      const parent = el.parentElement;
      // le schede di una stessa riga entrano a scalare
      if (parent?.classList.contains('tools-grid')) {
        el.style.setProperty(
          '--rv-d',
          `${(Array.prototype.indexOf.call(parent.children, el) % 4) * 0.05}s`,
        );
      }
      el.classList.add('rv');
      this.observer?.observe(el);
    });
  }
}
