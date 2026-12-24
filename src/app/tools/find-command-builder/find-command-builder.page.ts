// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { FND_DICTIONARIES } from './find-command-builder.i18n';
import { SHARE_SCHEMA } from './find-command-builder.share';
import {
  ACTIONS, AGES, COMPARES, DEFAULT_INPUT, EXEC_MODES, NAME_MODES, PERM_MODES, SIZE_UNITS, SYSTEMS, TIME_FIELDS, TIME_UNITS, TYPES,
  buildFind, type FindInput,
} from './find-command-builder';

type TextKey = 'start' | 'names' | 'excludes' | 'size' | 'time' | 'perm' | 'user' | 'group' | 'minDepth' | 'maxDepth' | 'command';
type ChoiceKey = 'nameMode' | 'type' | 'sizeCmp' | 'sizeUnit' | 'timeField' | 'age' | 'timeUnit' | 'permMode' | 'action' | 'execMode';

interface Choice {
  key: ChoiceKey;
  values: readonly string[];
}

const UNIT_LABELS: Record<FindInput['sizeUnit'], string> = { c: 'B', k: 'KiB', M: 'MiB', G: 'GiB' };

@Component({
  selector: 'app-find-command-builder',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './find-command-builder.page.html',
  styleUrl: '../rsync-command-builder/command-builder.scss',
})
export class FindCommandBuilderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal<FindInput>({ ...DEFAULT_INPUT });

  protected readonly systems: SegmentOption<FindInput['system']>[] = SYSTEMS.map((value) => ({ value, label: value === 'gnu' ? 'GNU (Linux)' : 'BSD (macOS)' }));
  protected readonly choices = {
    nameMode: { key: 'nameMode', values: NAME_MODES },
    type: { key: 'type', values: TYPES },
    sizeCmp: { key: 'sizeCmp', values: COMPARES },
    sizeUnit: { key: 'sizeUnit', values: SIZE_UNITS },
    timeField: { key: 'timeField', values: TIME_FIELDS },
    age: { key: 'age', values: AGES },
    timeUnit: { key: 'timeUnit', values: TIME_UNITS },
    permMode: { key: 'permMode', values: PERM_MODES },
    action: { key: 'action', values: ACTIONS },
    execMode: { key: 'execMode', values: EXEC_MODES },
  } satisfies Record<ChoiceKey, Choice>;

  private readonly built = computed(() => buildFind(this.input()));
  protected readonly result = computed(() => {
    const b = this.built();
    return b.ok ? b : null;
  });
  protected readonly errors = computed(() => {
    const b = this.built();
    return b.ok ? [] : b.errors;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const i = this.input() as unknown as Record<string, string | boolean>;
    return Object.fromEntries(Object.keys(SHARE_SCHEMA).map((key) => [key, i[key]]));
  };

  constructor() {
    this.i18n.register(FND_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    this.input.update((i) => ({ ...i, ...(data as Partial<FindInput>) }));
  }

  protected set<K extends keyof FindInput>(key: K, value: FindInput[K]): void {
    this.input.update((i) => ({ ...i, [key]: value }));
  }

  protected setText(key: TextKey, event: Event): void {
    this.set(key, (event.target as HTMLInputElement).value);
  }

  protected choose(key: ChoiceKey, event: Event): void {
    this.set(key, (event.target as HTMLSelectElement).value as FindInput[ChoiceKey]);
  }

  protected label(key: ChoiceKey, value: string): string {
    return key === 'sizeUnit' ? UNIT_LABELS[value as FindInput['sizeUnit']] : this.i18n.t(`fnd.opt.${key}.${value}`);
  }

  protected invalid(code: string): boolean {
    return this.errors().some((e) => e === code);
  }

  /** Testo della voce: il campo del tempo (modifica, accesso…) è a sua volta una chiave. */
  protected explain(key: string, params: Record<string, string | number> | undefined): string {
    const field = params?.['field'];
    return this.i18n.t('fnd.part.' + key, field ? { ...params, field: this.i18n.t('fnd.field.' + field) } : params);
  }

  protected clear(): void {
    this.input.set({ ...DEFAULT_INPUT });
  }
}
