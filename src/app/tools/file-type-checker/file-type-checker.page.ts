// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { MAX_FILES, MAX_NAME, analyzeName, blobSource, extensionOf, inspect, visibleName, type FileReport, type Warning } from './file-type-checker';
import { FTC_DICTIONARIES } from './file-type-checker.i18n';
import { SHARE_SCHEMA } from './file-type-checker.share';

type Row = FileReport | { name: string; size: number; error: true };

@Component({
  selector: 'app-file-type-checker',
  imports: [ShareLink, PrivacyNote, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './file-type-checker.page.html',
  styleUrl: './file-type-checker.page.scss',
})
export class FileTypeCheckerPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxName = MAX_NAME;
  protected readonly maxFiles = MAX_FILES;

  private readonly reports = signal<Row[]>([]);
  protected readonly busy = signal(false);
  protected readonly skipped = signal(0);
  protected readonly name = signal('');
  /** Cambia a ogni nuova scelta, pulizia o uscita: il ciclo precedente si ferma. */
  private job = 0;

  protected readonly rows = computed(() =>
    this.reports().map((r) => {
      const size = formatBytes(r.size, this.i18n.locale());
      const shown = visibleName(r.name);
      if ('error' in r) return { name: shown, size, type: '', exts: '', verdict: 'error', verdictText: this.i18n.t('ftc.verdict.error'), warnings: [] };
      return {
        name: shown,
        size,
        type: r.format ? `${r.format.label} · ${this.i18n.t('ftc.kind.' + r.format.kind)}` : '',
        exts: r.format ? r.format.exts.map((e) => '.' + e).join(', ') : '',
        verdict: r.verdict,
        verdictText: this.i18n.t('ftc.verdict.' + r.verdict, { ext: r.ext }),
        warnings: this.warningTexts(r.warnings),
      };
    }),
  );
  protected readonly report = computed(() =>
    this.rows()
      .map((r) => [`${r.name} (${r.size})`, r.type, r.verdictText, ...r.warnings].filter(Boolean).join(' | '))
      .join('\n'),
  );
  protected readonly nameResult = computed(() => {
    const n = this.name();
    if (!n.trim()) return null;
    return { ext: extensionOf(n), shown: visibleName(n), warnings: this.warningTexts(analyzeName(n)) };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { name: this.name };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(FTC_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.job++);
  }

  private warningTexts(warnings: readonly Warning[]): string[] {
    return warnings.map((w) => this.i18n.t('ftc.warn.' + w));
  }

  protected async onFiles(files: File[]): Promise<void> {
    const job = ++this.job;
    this.reports.set([]);
    this.skipped.set(Math.max(0, files.length - MAX_FILES));
    this.busy.set(true);
    for (const file of files.slice(0, MAX_FILES)) {
      let row: Row;
      try {
        row = await inspect(blobSource(file), file.name);
      } catch {
        row = { name: file.name, size: file.size, error: true };
      }
      if (job !== this.job) return;
      this.reports.update((list) => [...list, row]);
    }
    this.busy.set(false);
  }

  protected clear(): void {
    this.job++;
    this.reports.set([]);
    this.skipped.set(0);
    this.busy.set(false);
    this.name.set('');
  }
}
