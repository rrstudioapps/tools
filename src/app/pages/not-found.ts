// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../core/i18n/i18n.service';
import { ToolSearch } from '../shared/tool-search';
import { TOOLS } from '../tools/tools.registry';
import { toolSearchItem } from './tool-filter';

/** Quanti strumenti si mostrano al massimo. */
const MAX = 6;

/**
 * Pagina «non trovata»: dice che l'indirizzo non esiste e propone gli strumenti che gli somigliano, con una ricerca.
 * I suggerimenti compaiono solo nel browser: la pagina prerenderizzata (404.html) è la stessa per ogni indirizzo.
 */
@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container nf">
      <header>
        <p class="eyebrow">{{ i18n.t('notfound.eyebrow') }}</p>
        <h1>{{ i18n.t('notfound.title') }}</h1>
        <p class="lead">{{ i18n.t('notfound.lead') }}</p>
      </header>
      <div class="search">
        <label for="nf-q">{{ i18n.t('home.search.label') }}</label>
        <input id="nf-q" type="search" autocomplete="off" spellcheck="false" [placeholder]="i18n.t('home.search.ph')" [value]="query()" (input)="query.set($any($event.target).value)" />
      </div>
      <p class="status" role="status" aria-live="polite">{{ query().trim() && !tools().length ? i18n.t('home.empty') : '' }}</p>
      @if (tools().length) {
        <section aria-labelledby="nf-h">
          <h2 class="eyebrow" id="nf-h">{{ i18n.t(query().trim() ? 'palette.results' : 'notfound.maybe') }}</h2>
          <ul data-testid="nf-tools">
            @for (t of tools(); track t.id) {
              <li>
                <a [routerLink]="i18n.link(t.path)">{{ i18n.t(t.titleKey) }}</a>
                <span>{{ i18n.t(t.descriptionKey) }}</span>
              </li>
            }
          </ul>
        </section>
      }
      <p><a class="btn" [routerLink]="i18n.link('')">{{ i18n.t('notfound.home') }}</a></p>
    </div>
  `,
  styles: `
    .nf {
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
      padding-block: var(--space-6) var(--space-7);
    }
    h1 {
      margin: var(--space-3) 0;
      font-size: clamp(30px, 6vw, 44px);
    }
    .lead {
      margin: 0;
      max-width: 60ch;
      color: var(--ink-2);
    }
    .search {
      display: flex;
      flex-direction: column;
      gap: var(--space-2);
      max-width: 520px;
      input {
        height: 48px;
      }
    }
    .status {
      margin: 0;
      color: var(--ink-2);
      &:empty {
        display: none;
      }
    }
    ul {
      margin: var(--space-3) 0 0;
      padding: 0;
      list-style: none;
      border-top: 1px solid var(--line);
    }
    li {
      padding-block: var(--space-3);
      border-bottom: 1px solid var(--line);
    }
    li a {
      font-weight: var(--fw-bold);
    }
    li span {
      display: block;
      color: var(--ink-2);
      font-size: var(--fs-sm);
    }
  `,
})
export class NotFound {
  protected readonly i18n = inject(I18nService);
  protected readonly query = signal('');
  private readonly inBrowser = signal(false);
  private readonly search = computed(
    () => new ToolSearch(TOOLS.map((t) => toolSearchItem(t, { title: this.i18n.t(t.titleKey), description: this.i18n.t(t.descriptionKey) }))),
  );
  protected readonly tools = computed(() => {
    if (!this.inBrowser()) return [];
    const ids = this.query().trim() ? this.search().search(this.query()).slice(0, MAX) : this.search().suggest(this.i18n.slug());
    return ids.flatMap((id) => TOOLS.find((t) => t.id === id) ?? []);
  });

  constructor() {
    afterNextRender(() => this.inBrowser.set(true));
  }
}
