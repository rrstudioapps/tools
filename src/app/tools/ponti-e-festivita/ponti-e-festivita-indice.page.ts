// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BuildDay } from '../../core/build-day';
import { I18nService } from '../../core/i18n/i18n.service';
import { PrivacyNote } from '../../shared/privacy-note';
import { PONTI_E_FESTIVITA_DICTIONARIES } from './ponti-e-festivita.i18n';
import { PONTI_E_FESTIVITA_PATH, availableYears } from './ponti-e-festivita.routes';

/** Indice dello strumento: rimanda all'anno corrente e agli altri anni con pagina. */
@Component({
  selector: 'app-ponti-e-festivita-indice',
  imports: [RouterLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="container tool-page">
      <header class="tool-intro">
        <h1>{{ i18n.t('tool.pf.title') }}</h1>
        <p class="tool-lead">{{ i18n.t('pf.index.lead') }}</p>
      </header>
      <app-privacy-note />
      <p>
        <a class="btn primary" [routerLink]="link(current())" data-testid="pf-current">{{ i18n.t('pf.index.go', { year: current() }) }}</a>
      </p>
      <h2 class="eyebrow">{{ i18n.t('pf.index.years') }}</h2>
      <ul class="years" data-testid="pf-years">
        @for (y of years(); track y) {
          <li>
            <a [routerLink]="link(y)">{{ y }}</a>
            @if (y === current()) {
              <span class="hint">{{ i18n.t('pf.index.now') }}</span>
            }
          </li>
        }
      </ul>
    </div>
  `,
  styles: `
    .years {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3) var(--space-5);
      list-style: none;
      margin: 0;
      padding: 0;
      font-size: var(--fs-lg);
    }
    .hint {
      font-size: var(--fs-xs);
      color: var(--muted);
      margin-left: var(--space-2);
    }
  `,
})
export class PontiEFestivitaIndicePage {
  protected readonly i18n = inject(I18nService);
  private readonly buildDay = inject(BuildDay);

  protected readonly years = computed(() => availableYears(this.buildDay.day));
  /** Anno in corso al momento della build. */
  protected readonly current = computed(() => this.years()[0]);

  constructor() {
    this.i18n.register(PONTI_E_FESTIVITA_DICTIONARIES);
  }

  protected link(year: number): string {
    return this.i18n.link(`${PONTI_E_FESTIVITA_PATH}/${year}`);
  }
}
