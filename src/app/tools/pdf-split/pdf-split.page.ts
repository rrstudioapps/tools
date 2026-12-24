// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber, parseDecimal } from '../../shared/decimal';
import { saveBytes, safeFileName } from '../../shared/download';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { MAX_PAGES as MAX_BLANK_PAGES, inkFractionLuma, isBlank } from '../pdf-blank-pages/pdf-blank-pages';
import { samplePages } from '../pdf-blank-pages/pdf-blank-pages-browser';
import { LoadedPdf, PDF_SUFFIX, fallbackDocName } from '../pdf-common/pdf-file';
import { PdfSource } from '../pdf-common/pdf-source';
import { MAX_MB, MAX_PAGES, MIN_MB, type SplitError, type SplitMode, type SplitPart, partNames, splitPdf, zipParts } from './pdf-split';
import { PSB_DICTIONARIES } from './pdf-split.i18n';
import { SHARE_SCHEMA } from './pdf-split.share';

/** Filtro del rumore e margine ignorato nel riconoscere una pagina vuota (come in «Rimuovi pagine vuote»). */
const INK_OPTIONS = { margin: 3, minNeighbors: 1 };

interface Row {
  name: string;
  from: number;
  to: number;
  size: string;
  oversize: boolean;
  bytes: Uint8Array;
}

@Component({
  selector: 'app-pdf-split',
  imports: [Icon, PrivacyNote, PdfSource, Segmented, ShareLink, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-split.page.html',
  styleUrl: './pdf-split.page.scss',
})
export class PdfSplitPage {
  protected readonly i18n = inject(I18nService);
  protected readonly pdf = signal<LoadedPdf | null>(null);
  protected readonly mode = signal<SplitMode>('bookmarks');
  /** Testo dei campi così come digitato (null = valore predefinito): riscriverlo mentre si digita cancellerebbe «0,». */
  private readonly maxRaw = signal<string | null>(null);
  private readonly thresholdRaw = signal<string | null>(null);
  protected readonly maxText = computed(() => this.maxRaw() ?? formatNumber(5, this.i18n.lang()));
  protected readonly thresholdText = computed(() => this.thresholdRaw() ?? formatNumber(0.1, this.i18n.lang()));
  private readonly maxMb = computed(() => parseDecimal(this.maxText(), this.i18n.lang()) ?? NaN);
  private readonly threshold = computed(() => Math.max(0, Math.min(5, parseDecimal(this.thresholdText(), this.i18n.lang()) ?? 0)));
  protected readonly busy = signal(false);
  protected readonly progress = signal('');
  private readonly error = signal<SplitError | 'build' | null>(null);
  private readonly result = signal<{ base: string; mode: SplitMode; parts: SplitPart[] } | null>(null);

  protected readonly modes = computed<SegmentOption<SplitMode>[]>(() => [
    { value: 'bookmarks', label: this.i18n.t('psb.m.bookmarks') },
    { value: 'size', label: this.i18n.t('psb.m.size') },
    { value: 'blank', label: this.i18n.t('psb.m.blank') },
  ]);
  protected readonly errorText = computed(() => {
    const e = this.error();
    if (!e || e === 'cancelled') return '';
    if (e === 'build') return this.i18n.t('pc.err.build');
    const max = e === 'pages' ? (this.mode() === 'blank' ? MAX_BLANK_PAGES : MAX_PAGES) : 0;
    return this.i18n.t('psb.err.' + e, { max, min: MIN_MB.toLocaleString(this.i18n.locale()), top: MAX_MB });
  });
  protected readonly maxInvalid = computed(() => this.error() === 'maxMb');
  protected readonly rows = computed<Row[]>(() => {
    const r = this.result();
    if (!r) return [];
    const names = partNames(r.base, r.parts, r.mode, { part: this.i18n.t('psb.word.part'), start: this.i18n.t('psb.word.start') });
    return r.parts.map((p, i) => ({
      name: names[i],
      from: p.from + 1,
      to: p.to + 1,
      size: formatBytes(p.bytes.length, this.i18n.locale()),
      oversize: p.oversize,
      bytes: p.bytes,
    }));
  });

  /** Numero progressivo dell'elaborazione: cambiando file o impostazioni i risultati vecchi vengono scartati. */
  private token = 0;

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ mode: this.mode(), maxMb: this.maxMb(), threshold: this.threshold() });

  constructor() {
    this.i18n.register(PSB_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.token++);
  }

  protected restoreShared(s: ShareData): void {
    if (s['mode'] === 'bookmarks' || s['mode'] === 'size' || s['mode'] === 'blank') this.mode.set(s['mode']);
    if (typeof s['maxMb'] === 'number') this.maxRaw.set(formatNumber(s['maxMb'], this.i18n.lang()));
    if (typeof s['threshold'] === 'number') this.thresholdRaw.set(formatNumber(s['threshold'], this.i18n.lang()));
    this.reset();
  }

  protected reset(): void {
    this.token++;
    this.busy.set(false);
    this.progress.set('');
    this.error.set(null);
    this.result.set(null);
  }

  protected setMode(mode: SplitMode): void {
    this.mode.set(mode);
    this.reset();
  }

  protected setNumber(target: 'maxMb' | 'threshold', e: Event): void {
    (target === 'maxMb' ? this.maxRaw : this.thresholdRaw).set((e.target as HTMLInputElement).value);
    this.reset();
  }

  protected onLoaded(p: LoadedPdf): void {
    this.reset();
    this.pdf.set(p);
  }

  protected onCleared(): void {
    this.reset();
    this.pdf.set(null);
  }

  protected async split(): Promise<void> {
    const p = this.pdf();
    if (!p || this.busy()) return;
    this.reset();
    const mine = this.token;
    const cancelled = () => mine !== this.token;
    const mode = this.mode();
    this.busy.set(true);
    try {
      let blank: boolean[] | undefined;
      if (mode === 'blank') {
        if (p.pages > MAX_BLANK_PAGES) {
          this.error.set('pages');
          return;
        }
        const samples = await samplePages(p.bytes, (d, t) => !cancelled() && this.progress.set(this.i18n.t('psb.progress.scan', { done: d, total: t })), cancelled);
        if (cancelled()) return;
        const t = this.threshold();
        blank = samples.map((s) => isBlank(inkFractionLuma(s.luma, s.width, s.height, INK_OPTIONS), t));
      }
      const r = await splitPdf(p.bytes, { mode, maxMb: this.maxMb() }, {
        blank,
        cancelled,
        onPage: (done, total) => {
          if (!cancelled()) this.progress.set(this.i18n.t('psb.progress.split', { done, total }));
        },
      });
      if (cancelled()) return;
      if (r.ok) this.result.set({ base: safeFileName(p.base, fallbackDocName(this.i18n.lang())), mode, parts: r.parts });
      else this.error.set(r.error);
    } catch {
      if (!cancelled()) this.error.set('build');
    } finally {
      if (!cancelled()) {
        this.busy.set(false);
        this.progress.set('');
      }
    }
  }

  protected downloadPart(row: Row): void {
    saveBytes(row.bytes, row.name, 'application/pdf');
  }

  protected downloadZip(): void {
    const r = this.result();
    if (!r) return;
    const zip = zipParts(this.rows().map((x) => x.name), r.parts);
    saveBytes(zip, `${r.base}-${PDF_SUFFIX.split[this.i18n.lang()]}.zip`, 'application/zip');
  }
}
