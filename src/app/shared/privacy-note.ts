// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio tools
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Icon } from './icon';
import { I18nService } from '../core/i18n/i18n.service';

/**
 * Nota "I tuoi dati restano sul tuo dispositivo" da usare nei tool: una riga sola, con il lucchetto.
 * `detail` sostituisce la frase standard quando lo strumento ha da dire qualcosa di più preciso
 * (es. dati personali), così non si accumulano più note di privacy una sotto l'altra.
 */
@Component({
  selector: 'app-privacy-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <p class="note" role="note">
      <app-icon name="lock" />
      <span><strong>{{ i18n.t('privacy.headline') }}.</strong>&ngsp;<span [class.more]="!detail()">{{ detail() ?? i18n.t('privacy.short') }}</span></span>
    </p>
  `,
  styles: `
    .note {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      margin: 0;
      color: var(--ink-2);
      font-size: var(--fs-sm);
    }
    app-icon {
      flex: none;
      font-size: 14px;
    }
    /* su telefono basta la prima frase: una riga sola, lo strumento parte prima */
    @media (max-width: 640px) {
      .more {
        display: none;
      }
    }
    strong {
      color: var(--ink);
    }
  `,
})
export class PrivacyNote {
  protected readonly i18n = inject(I18nService);
  /** Frase al posto di quella standard (già tradotta). */
  readonly detail = input<string | null>(null);
}
