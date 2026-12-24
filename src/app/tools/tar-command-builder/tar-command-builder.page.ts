// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { TRC_DICTIONARIES } from './tar-command-builder.i18n';
import { SHARE_SCHEMA } from './tar-command-builder.share';
import { COMPRESSIONS, DEFAULT_INPUT, EXTENSIONS, MODES, SYSTEMS, buildTar, type Mode, type TarInput } from './tar-command-builder';

type TextKey = 'archive' | 'files' | 'members' | 'baseDir' | 'destDir' | 'excludes' | 'strip';

@Component({
  selector: 'app-tar-command-builder',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tar-command-builder.page.html',
  styleUrl: '../rsync-command-builder/command-builder.scss',
})
export class TarCommandBuilderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal<TarInput>({ ...DEFAULT_INPUT });
  protected readonly compressions = COMPRESSIONS;
  protected readonly extensions = EXTENSIONS;
  protected readonly systems: SegmentOption<TarInput['system']>[] = SYSTEMS.map((value) => ({ value, label: value === 'gnu' ? 'GNU (Linux)' : 'BSD (macOS)' }));
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => MODES.map((value) => ({ value, label: this.i18n.t('trc.mode.' + value) })));

  private readonly built = computed(() => buildTar(this.input()));
  protected readonly result = computed(() => {
    const b = this.built();
    return b.ok ? b : null;
  });
  protected readonly errors = computed(() => {
    const b = this.built();
    return b.ok ? [] : b.errors;
  });
  /** Ciò che non è ancora stato scritto è un elenco di cose da fare, non un errore. */
  protected readonly started = computed(() => Boolean(this.input().archive || this.input().files));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const i = this.input() as unknown as Record<string, string | boolean>;
    return Object.fromEntries(Object.keys(SHARE_SCHEMA).map((key) => [key, i[key]]));
  };

  constructor() {
    this.i18n.register(TRC_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    this.input.update((i) => ({ ...i, ...(data as Partial<TarInput>) }));
  }

  protected set<K extends keyof TarInput>(key: K, value: TarInput[K]): void {
    this.input.update((i) => ({ ...i, [key]: value }));
  }

  protected setText(key: TextKey, event: Event): void {
    this.set(key, (event.target as HTMLInputElement).value);
  }

  protected setCompression(event: Event): void {
    this.set('compression', (event.target as HTMLSelectElement).value as TarInput['compression']);
  }

  protected invalid(code: string): boolean {
    return this.started() && this.errors().some((e) => e === code);
  }

  protected clear(): void {
    this.input.set({ ...DEFAULT_INPUT });
  }
}
