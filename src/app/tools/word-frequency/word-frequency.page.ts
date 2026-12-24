// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import type { StopChoice } from '../word-counter/text-count';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_MIN_LENGTH, MAX_TEXT, analyze, toCsv, type GramSize, type Show } from './word-frequency';
import { WFQ_DICTIONARIES } from './word-frequency.i18n';
import { MAX_EXCLUDE, MAX_SHARED_TEXT, SHARE_SCHEMA } from './word-frequency.share';

type Size = '1' | '2' | '3';
/** Byte massimi di un file caricato. */
const MAX_FILE = 2_000_000;
const PAGE_SIZES = [25, 50, 100, 500] as const;

@Component({
  selector: 'app-word-frequency',
  imports: [CopyButton, FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './word-frequency.page.html',
  styleUrl: './word-frequency.page.scss',
})
export class WordFrequencyPage {
  protected readonly i18n = inject(I18nService);
  protected readonly maxText = MAX_TEXT;
  protected readonly maxExclude = MAX_EXCLUDE;
  protected readonly maxMin = MAX_MIN_LENGTH;
  protected readonly pageSizes = PAGE_SIZES;
  protected readonly stops: readonly StopChoice[] = ['auto', 'it', 'en', 'none'];
  protected readonly shows: readonly Show[] = ['all', 'repeated', 'hapax'];

  protected readonly text = signal('');
  protected readonly size = signal<Size>('1');
  protected readonly sizes = computed<SegmentOption<Size>[]>(() =>
    (['1', '2', '3'] as const).map((v) => ({ value: v, label: this.i18n.t('wfq.size.' + v) })),
  );
  protected readonly stop = signal<StopChoice>('auto');
  protected readonly exclude = signal('');
  protected readonly caseSensitive = signal(false);
  protected readonly splitElisions = signal(true);
  protected readonly numbers = signal(true);
  protected readonly minText = signal('1');
  protected readonly show = signal<Show>('all');
  protected readonly limit = signal(50);
  protected readonly fileError = signal(false);

  protected readonly minLength = computed(() => {
    const n = Number(this.minText().trim());
    return Number.isInteger(n) && n >= 1 && n <= MAX_MIN_LENGTH ? n : null;
  });

  protected readonly result = computed(() =>
    analyze(this.text(), {
      size: Number(this.size()) as GramSize,
      stop: this.stop(),
      exclude: this.exclude(),
      caseSensitive: this.caseSensitive(),
      splitElisions: this.splitElisions(),
      numbers: this.numbers(),
      minLength: this.minLength() ?? 1,
      show: this.show(),
    }),
  );
  protected readonly rows = computed(() => {
    const terms = this.result().terms;
    const top = terms.reduce((m, t) => Math.max(m, t.count), 1);
    const lang = this.i18n.lang();
    return terms.slice(0, this.limit()).map((t) => ({
      term: t.term,
      count: t.count,
      percent: `${formatNumber(Math.round(t.percent * 100) / 100, lang, 2)}%`,
      width: (t.count / top) * 100,
    }));
  });
  protected readonly copyText = computed(() => this.result().terms.map((t) => `${t.term}\t${t.count}`).join('\n'));

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    // un testo troppo lungo resta fuori: meglio niente che un testo tagliato
    ...(this.text().length <= MAX_SHARED_TEXT ? { text: this.text() } : {}),
    size: this.size(),
    stop: this.stop(),
    exclude: this.exclude().slice(0, MAX_EXCLUDE),
    case: this.caseSensitive(),
    elisions: this.splitElisions(),
    numbers: this.numbers(),
    min: this.minLength() ?? 1,
    show: this.show(),
  });

  constructor() {
    this.i18n.register(WFQ_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const { text, size, stop, exclude, elisions, numbers, min, show } = data;
    if (typeof text === 'string') this.text.set(text);
    if (size === '1' || size === '2' || size === '3') this.size.set(size);
    if (typeof stop === 'string') this.setStop(stop);
    if (typeof exclude === 'string') this.exclude.set(exclude);
    if (typeof data['case'] === 'boolean') this.caseSensitive.set(data['case']);
    if (typeof elisions === 'boolean') this.splitElisions.set(elisions);
    if (typeof numbers === 'boolean') this.numbers.set(numbers);
    if (typeof min === 'number') this.minText.set(String(min));
    if (typeof show === 'string') this.setShow(show);
  }

  protected setStop(value: string): void {
    this.stop.set(this.stops.find((s) => s === value) ?? 'auto');
  }

  protected setShow(value: string): void {
    this.show.set(this.shows.find((s) => s === value) ?? 'all');
  }

  protected async load(file: File): Promise<void> {
    this.fileError.set(false);
    if (file.size > MAX_FILE) {
      this.fileError.set(true);
      return;
    }
    try {
      const content = await file.text();
      if (content.length > MAX_TEXT) this.fileError.set(true);
      else this.text.set(content);
    } catch {
      this.fileError.set(true);
    }
  }

  protected setText(value: string): void {
    this.text.set(value);
    this.fileError.set(false);
  }

  protected example(): void {
    this.setText(this.i18n.t('wfq.example'));
  }

  protected clear(): void {
    this.setText('');
    this.exclude.set('');
  }

  protected download(): void {
    const t = (k: string) => this.i18n.t(k);
    const header = [t('wfq.col.term.' + this.size()), t('wfq.col.count'), t('wfq.col.percent')];
    const csv = toCsv(this.result().terms, header, this.i18n.lang() === 'it' ? ';' : ',');
    // il BOM fa leggere gli accenti anche a Excel
    saveBytes(new TextEncoder().encode('\uFEFF' + csv), t('wfq.file'), 'text/csv;charset=utf-8');
  }
}
