// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { RSY_DICTIONARIES } from './rsync-command-builder.i18n';
import { SHARE_SCHEMA } from './rsync-command-builder.share';
import { COPY_MODES, DEFAULT_INPUT, DIRECTIONS, FLAGS, buildRsync, type CopyMode, type Direction, type RsyncInput } from './rsync-command-builder';

type TextKey = 'source' | 'dest' | 'user' | 'host' | 'port' | 'key' | 'bwlimit' | 'excludes';

@Component({
  selector: 'app-rsync-command-builder',
  imports: [ShareLink, PrivacyNote, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './rsync-command-builder.page.html',
  styleUrl: './command-builder.scss',
})
export class RsyncCommandBuilderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal<RsyncInput>({ ...DEFAULT_INPUT });
  protected readonly flags = FLAGS;

  protected readonly directions = computed<SegmentOption<Direction>[]>(() => DIRECTIONS.map((value) => ({ value, label: this.i18n.t('rsy.dir.' + value) })));
  protected readonly copyModes = computed<SegmentOption<CopyMode>[]>(() => COPY_MODES.map((value) => ({ value, label: this.i18n.t('rsy.copy.' + value) })));

  private readonly built = computed(() => buildRsync(this.input()));
  protected readonly result = computed(() => {
    const b = this.built();
    return b.ok ? b : null;
  });
  protected readonly errors = computed(() => {
    const b = this.built();
    return b.ok ? [] : b.errors;
  });
  /** Ciò che non è ancora stato scritto è un elenco di cose da fare, non un errore. */
  protected readonly started = computed(() => {
    const i = this.input();
    return Boolean(i.source || i.dest || i.host);
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const i = this.input();
    return { direction: i.direction, copy: i.copy, ...Object.fromEntries(FLAGS.map((flag) => [flag, i[flag]])) };
  };

  constructor() {
    this.i18n.register(RSY_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    this.input.update((i) => ({ ...i, ...(data as Partial<RsyncInput>) }));
  }

  protected set<K extends keyof RsyncInput>(key: K, value: RsyncInput[K]): void {
    this.input.update((i) => ({ ...i, [key]: value }));
  }

  protected setText(key: TextKey, event: Event): void {
    this.set(key, (event.target as HTMLInputElement).value);
  }

  protected invalid(code: string): boolean {
    return this.started() && this.errors().some((e) => e === code);
  }

  protected clear(): void {
    this.input.set({ ...DEFAULT_INPUT });
  }
}
