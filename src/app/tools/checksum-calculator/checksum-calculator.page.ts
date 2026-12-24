// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import {
  CHECK_IDS, MAX_FILE_BYTES, MAX_NUMBER, MAX_TEXT, SUM_IDS, SUM_LABEL, checkNumber, createSums, matching, parseHex, sumBytes,
  type CheckId, type SumResult,
} from './checksum-calculator';
import { CKS_DICTIONARIES } from './checksum-calculator.i18n';
import { SHARE_SCHEMA } from './checksum-calculator.share';

type Mode = 'sum' | 'digit';
type Format = 'text' | 'hex';

const CHUNK = 1024 * 1024;

@Component({
  selector: 'app-checksum-calculator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './checksum-calculator.page.html',
  styleUrl: './checksum-calculator.page.scss',
})
export class ChecksumCalculatorPage {
  protected readonly i18n = inject(I18nService);

  protected readonly maxText = MAX_TEXT;
  protected readonly maxNumber = MAX_NUMBER;
  protected readonly checkIds = CHECK_IDS;

  protected readonly mode = signal<Mode>('sum');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'sum', label: this.i18n.t('cks.mode.sum') },
    { value: 'digit', label: this.i18n.t('cks.mode.digit') },
  ]);
  protected readonly format = signal<Format>('text');
  protected readonly formats = computed<SegmentOption<Format>[]>(() => [
    { value: 'text', label: this.i18n.t('cks.format.text') },
    { value: 'hex', label: this.i18n.t('cks.format.hex') },
  ]);
  protected readonly text = signal('');
  protected readonly expected = signal('');

  protected readonly fileName = signal('');
  private readonly fileSize = signal(0);
  private readonly fileResult = signal<SumResult | null>(null);
  protected readonly progress = signal<number | null>(null);
  private readonly fileError = signal<'' | 'tooLarge' | 'read'>('');
  /** Cambia a ogni nuovo file, annullamento o uscita: il ciclo di lettura più vecchio si ferma. */
  private job = 0;

  private readonly bytes = computed(() => {
    const t = this.text();
    if (this.format() === 'hex') return parseHex(t);
    return new TextEncoder().encode(t);
  });
  protected readonly inputError = computed(() => {
    const e = this.fileError();
    if (e) return this.i18n.t('cks.err.' + e, { max: formatBytes(MAX_FILE_BYTES, this.i18n.locale()) });
    if (this.fileName()) return '';
    if (this.text().length > MAX_TEXT) return this.i18n.t('cks.err.tooLong');
    return this.bytes() ? '' : this.i18n.t('cks.err.hex');
  });
  private readonly result = computed<SumResult | null>(() => {
    if (this.fileName()) return this.fileResult();
    const b = this.bytes();
    return b && b.length && this.text().length <= MAX_TEXT ? sumBytes(b) : null;
  });
  protected readonly meta = computed(() => {
    const size = this.fileName() ? this.fileSize() : (this.bytes()?.length ?? 0);
    return formatBytes(size, this.i18n.locale());
  });
  protected readonly matches = computed(() => {
    const r = this.result();
    return r ? matching(this.expected(), r) : [];
  });
  protected readonly rows = computed(() => {
    const r = this.result();
    if (!r) return [];
    const m = this.matches();
    return SUM_IDS.map((id) => ({ id, label: SUM_LABEL[id], value: r[id], match: m.includes(id) }));
  });
  protected readonly compareMessage = computed(() => {
    if (!this.expected().trim() || !this.result()) return '';
    const m = this.matches();
    return m.length ? this.i18n.t('cks.cmp.match', { algo: m.map((id) => SUM_LABEL[id]).join(', ') }) : this.i18n.t('cks.cmp.none');
  });
  protected readonly copyAll = computed(() => this.rows().map((r) => `${r.label}: ${r.value}`).join('\n'));

  // cifre di controllo
  protected readonly algo = signal<CheckId>('luhn');
  protected readonly number = signal('');
  private readonly check = computed(() => checkNumber(this.algo(), this.number()));
  protected readonly checkError = computed(() => {
    const c = this.check();
    return c.ok || c.error === 'empty' ? '' : this.i18n.t('cks.err.' + (c.error === 'chars' ? 'chars' : 'number'), { max: MAX_NUMBER });
  });
  protected readonly report = computed(() => {
    const c = this.check();
    return c.ok ? c.report : null;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, format: this.format, text: this.text, algo: this.algo };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    this.removeFile();
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(CKS_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.job++);
  }

  protected async onFile(file: File): Promise<void> {
    this.removeFile();
    if (file.size > MAX_FILE_BYTES) {
      this.fileError.set('tooLarge');
      return;
    }
    const job = this.job;
    this.fileName.set(file.name);
    this.fileSize.set(file.size);
    this.progress.set(0);
    const sums = createSums();
    try {
      for (let at = 0; at < file.size; at += CHUNK) {
        const chunk = new Uint8Array(await file.slice(at, at + CHUNK).arrayBuffer());
        // un respiro fra un blocco e l'altro: la pagina resta reattiva e «Annulla» funziona
        await new Promise((resolve) => setTimeout(resolve));
        if (job !== this.job) return;
        sums.update(chunk);
        this.progress.set(Math.round((Math.min(at + CHUNK, file.size) / file.size) * 100));
      }
      this.fileResult.set(sums.result());
      this.progress.set(null);
    } catch {
      if (job !== this.job) return;
      this.removeFile();
      this.fileError.set('read');
    }
  }

  protected removeFile(): void {
    this.job++;
    this.fileName.set('');
    this.fileResult.set(null);
    this.fileError.set('');
    this.progress.set(null);
  }

  protected onText(value: string): void {
    this.fileError.set('');
    this.text.set(value);
  }

  protected clear(): void {
    this.removeFile();
    this.text.set('');
    this.expected.set('');
    this.number.set('');
  }
}
