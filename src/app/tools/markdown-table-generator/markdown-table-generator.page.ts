// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './markdown-table-generator.share';
import { MDT_DICTIONARIES } from './markdown-table-generator.i18n';
import {
  MAX_COLS, MAX_ROWS, addCol, addRow, emptyTable, importTable, removeCol, removeRow, setAlign, setCell, toDelimited, toMarkdown,
  type Align, type ImportError, type ImportFormat, type MdTable,
} from './markdown-table-generator';

type OutFormat = 'markdown' | 'csv' | 'tsv';

@Component({
  selector: 'app-markdown-table-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './markdown-table-generator.page.html',
  styleUrl: './markdown-table-generator.page.scss',
})
export class MarkdownTableGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly maxRows = MAX_ROWS;
  protected readonly maxCols = MAX_COLS;
  protected readonly table = signal<MdTable>(emptyTable(3, 2));
  protected readonly importText = signal('');
  protected readonly importError = signal<ImportError | null>(null);
  protected readonly importInfo = signal<{ format: ImportFormat; cols: number; rows: number; truncated: boolean } | null>(null);
  protected readonly format = signal<OutFormat>('markdown');
  protected readonly aligned = signal(true);

  protected readonly formats = computed<SegmentOption<OutFormat>[]>(() => [
    { value: 'markdown', label: 'Markdown' },
    { value: 'csv', label: 'CSV' },
    { value: 'tsv', label: 'TSV' },
  ]);
  protected readonly alignOptions: readonly Align[] = ['left', 'center', 'right'];
  protected readonly cols = computed(() => this.table().header.map((_, i) => i));
  protected readonly output = computed(() => {
    const t = this.table();
    const f = this.format();
    return f === 'markdown' ? toMarkdown(t, this.aligned()) : toDelimited(t, f === 'csv' ? ',' : '\t');
  });
  protected readonly importMessage = computed(() => {
    const i = this.importInfo();
    if (!i) return '';
    const msg = this.i18n.t('mdt.import.done', { format: this.i18n.t('mdt.fmt.' + i.format), cols: i.cols, rows: i.rows });
    return i.truncated ? msg + ' ' + this.i18n.t('mdt.import.truncated', { rows: MAX_ROWS, cols: MAX_COLS }) : msg;
  });
  /** Annuncio per i lettori di schermo dopo un'azione sulla griglia. */
  protected readonly notice = signal('');

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => snapshotShare({ format: this.format, aligned: this.aligned });
  protected restoreShared(data: ShareData): void {
    applyShare(data, { format: this.format, aligned: this.aligned });
  }

  constructor() {
    this.i18n.register(MDT_DICTIONARIES);
  }

  protected load(): void {
    const r = importTable(this.importText());
    if (!r.ok) {
      this.importError.set(r.error);
      this.importInfo.set(null);
      return;
    }
    this.importError.set(null);
    this.table.set(r.table);
    this.importInfo.set({ format: r.format, cols: r.table.header.length, rows: r.table.rows.length, truncated: r.truncated });
  }

  protected clearAll(): void {
    this.table.set(emptyTable(3, 2));
    this.importText.set('');
    this.importError.set(null);
    this.importInfo.set(null);
    this.notice.set(this.i18n.t('mdt.cleared'));
  }

  protected edit(r: number, c: number, value: string): void {
    this.table.update((t) => setCell(t, r, c, value));
  }

  protected align(c: number, value: string): void {
    if (value === 'left' || value === 'center' || value === 'right') this.table.update((t) => setAlign(t, c, value));
  }

  protected insertRow(after: number): void {
    this.table.update((t) => addRow(t, after));
    this.notice.set(this.i18n.t('mdt.row.added', { n: after + 1 }));
    this.focusCell(after + 1, 0);
  }

  protected deleteRow(r: number): void {
    this.table.update((t) => removeRow(t, r));
    this.notice.set(this.i18n.t('mdt.row.removed', { n: r }));
    this.focusCell(Math.min(r, this.table().rows.length), 0);
  }

  protected insertCol(after: number): void {
    this.table.update((t) => addCol(t, after));
    this.notice.set(this.i18n.t('mdt.col.added', { n: after + 2 }));
    this.focusCell(0, after + 1);
  }

  protected deleteCol(c: number): void {
    this.table.update((t) => removeCol(t, c));
    this.notice.set(this.i18n.t('mdt.col.removed', { n: c + 1 }));
    this.focusCell(0, Math.min(c, this.table().header.length - 1));
  }

  /** Frecce, Invio: spostano il fuoco fra le celle. Tab e Maiusc+Tab restano quelli del browser, quindi il fuoco non resta mai intrappolato. */
  protected onKey(ev: KeyboardEvent, r: number, c: number): void {
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const input = ev.target as HTMLInputElement;
    const lastRow = this.table().rows.length;
    const lastCol = this.table().header.length - 1;
    let to: [number, number] | null = null;
    switch (ev.key) {
      case 'ArrowDown':
        to = [Math.min(r + 1, lastRow), c];
        break;
      case 'ArrowUp':
        to = [Math.max(r - 1, 0), c];
        break;
      case 'Enter':
        to = [ev.shiftKey ? Math.max(r - 1, 0) : Math.min(r + 1, lastRow), c];
        break;
      case 'ArrowRight':
        // dentro al testo le frecce spostano il cursore: si cambia cella solo ai bordi
        if (input.selectionEnd === input.value.length) to = [r, Math.min(c + 1, lastCol)];
        break;
      case 'ArrowLeft':
        if (input.selectionStart === 0 && (input.selectionEnd === 0 || input.selectionEnd === input.value.length)) to = [r, Math.max(c - 1, 0)];
        break;
      default:
        return;
    }
    if (!to) return;
    ev.preventDefault();
    this.focusCell(to[0], to[1]);
  }

  private focusCell(r: number, c: number): void {
    // dopo il rendering della nuova griglia
    setTimeout(() => {
      const el = this.host.nativeElement.querySelector<HTMLInputElement>(`[data-cell="${r}-${c}"]`);
      if (el) {
        el.focus();
        el.select();
      }
    });
  }
}
