// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  CAPABILITIES, DEFAULT_CONFIG, HARDENING, PROTECT_HOME, PROTECT_SYSTEM, RESTARTS, SERVICE_TYPES, buildUnits,
  type Hardening, type Schedule, type Scope, type UnitConfig,
} from './systemd-unit-generator';
import { SDU_DICTIONARIES } from './systemd-unit-generator.i18n';
import { SHARE_SCHEMA } from './systemd-unit-generator.share';

type TextKey = {
  [K in keyof UnitConfig]: UnitConfig[K] extends string ? K : never;
}[keyof UnitConfig];

@Component({
  selector: 'app-systemd-unit-generator',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './systemd-unit-generator.page.html',
  styleUrl: './systemd-unit-generator.page.scss',
})
export class SystemdUnitGeneratorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly cfg = signal<UnitConfig>({ ...DEFAULT_CONFIG });
  protected readonly scopes = computed<SegmentOption<Scope>[]>(() => [
    { value: 'system', label: this.i18n.t('sdu.scope.system') },
    { value: 'user', label: this.i18n.t('sdu.scope.user') },
  ]);
  protected readonly schedules = computed<SegmentOption<Schedule>[]>(() => [
    { value: 'calendar', label: this.i18n.t('sdu.schedule.calendar') },
    { value: 'interval', label: this.i18n.t('sdu.schedule.interval') },
  ]);
  protected readonly types = SERVICE_TYPES;
  protected readonly restarts = RESTARTS;
  protected readonly protectSystem = PROTECT_SYSTEM;
  protected readonly protectHome = PROTECT_HOME;
  protected readonly capabilities = CAPABILITIES;
  protected readonly hardening = HARDENING;

  protected readonly result = computed(() => buildUnits(this.cfg()));
  protected readonly errors = computed(() => this.messages('error'));
  protected readonly warnings = computed(() => this.messages('warn'));
  /** Senza nome e comando non si mostra un elenco di errori su una pagina appena aperta. */
  protected readonly untouched = computed(() => !this.cfg().name.trim() && !this.cfg().execStart.trim());

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const c = this.cfg();
    return {
      scope: c.scope, type: c.type, restart: c.restart, waitNetwork: c.waitNetwork, remainAfterExit: c.remainAfterExit,
      hardening: [...c.hardening], protectSystem: c.protectSystem, protectHome: c.protectHome, capabilities: c.capabilities,
      timer: c.timer, schedule: c.schedule, persistent: c.persistent,
    };
  };

  constructor() {
    this.i18n.register(SDU_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    // valori già validati dallo schema
    this.cfg.update((c) => ({ ...c, ...(data as Partial<UnitConfig>) }));
  }

  protected set<K extends keyof UnitConfig>(key: K, value: UnitConfig[K]): void {
    this.cfg.update((c) => ({ ...c, [key]: value }));
  }

  protected text(key: TextKey, event: Event): void {
    this.set(key, (event.target as HTMLInputElement).value as never);
  }

  protected toggleHardening(key: Hardening, on: boolean): void {
    this.cfg.update((c) => ({ ...c, hardening: on ? [...c.hardening, key] : c.hardening.filter((h) => h !== key) }));
  }

  protected hasError(...codes: string[]): boolean {
    return !this.untouched() && this.result().issues.some((i) => i.level === 'error' && codes.includes(i.code));
  }

  /** Campo con un errore: per direttiva (`params.field`) o per codice. */
  protected invalid(key: string): true | null {
    const bad = !this.untouched() && this.result().issues.some((i) => i.level === 'error' && (i.code === key || i.params?.['field'] === key));
    return bad || null;
  }

  protected clear(): void {
    this.cfg.set({ ...DEFAULT_CONFIG });
  }

  protected download(kind: 'service' | 'timer'): void {
    const r = this.result();
    const text = r[kind];
    if (text) saveBytes(new TextEncoder().encode(text), `${r.name}.${kind}`, 'text/plain;charset=utf-8');
  }

  private messages(level: 'error' | 'warn'): string[] {
    return this.result()
      .issues.filter((i) => i.level === level)
      .map((i) => this.i18n.t(`sdu.issue.${i.code}`, i.params));
  }
}
