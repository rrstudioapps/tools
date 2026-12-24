// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { parseCsv } from '../csv-json-converter/convert-io';
import { renderSvg } from '../svg-to-png/svg-to-png-render';
import {
  CHART_H, CHART_W, ChartError, MAX_TEXT, PALETTE, TYPES, chartSvg, isPie, readData, slices, type ChartData, type ChartType,
} from './chart-maker';
import { CHM_DICTIONARIES } from './chart-maker.i18n';
import { SHARE_SCHEMA } from './chart-maker.share';

@Component({
  selector: 'app-chart-maker',
  imports: [ShareLink, PrivacyNote],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './chart-maker.page.html',
  styleUrl: './chart-maker.page.scss',
})
export class ChartMakerPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private parseToken = 0;

  protected readonly types = TYPES;
  protected readonly maxText = MAX_TEXT;
  protected readonly width = CHART_W;
  protected readonly height = CHART_H;

  protected readonly text = signal('');
  protected readonly type = signal<ChartType>('bar');
  protected readonly title = signal('');
  protected readonly yLabel = signal('');
  protected readonly values = signal(true);
  protected readonly legend = signal(true);
  protected readonly fromZero = signal(false);
  private readonly colors = signal<string[]>([]);
  protected readonly pieSeries = signal(0);
  private readonly matrix = signal<string[][]>([]);
  protected readonly pngFailed = signal(false);

  protected readonly pie = computed(() => isPie(this.type()));

  private readonly parsed = computed<{ data: ChartData | null; error: string }>(() => {
    const m = this.matrix();
    if (!m.length) return { data: null, error: '' };
    try {
      return { data: readData(m, this.i18n.lang(), (n) => this.i18n.t('chm.series.n', { n })), error: '' };
    } catch (e) {
      return { data: null, error: this.errorText(e) };
    }
  });
  protected readonly data = computed(() => this.parsed().data);
  protected readonly usedSeries = computed(() => Math.min(this.pieSeries(), (this.data()?.series.length ?? 1) - 1));

  private readonly drawn = computed<{ svg: string; error: string }>(() => {
    const data = this.data();
    if (!data) return { svg: '', error: '' };
    const lang = this.i18n.lang();
    try {
      return {
        svg: chartSvg(data, {
          type: this.type(),
          title: this.title().trim(),
          yLabel: this.yLabel().trim(),
          values: this.values(),
          legend: this.legend(),
          fromZero: this.fromZero(),
          colors: this.colors(),
          pieSeries: this.usedSeries(),
          format: (n) => formatNumber(n, lang, 4),
        }),
        error: '',
      };
    } catch (e) {
      return { svg: '', error: this.errorText(e) };
    }
  });
  protected readonly svg = computed(() => this.drawn().svg);
  protected readonly error = computed(() => this.parsed().error || this.drawn().error);
  /** Anteprima come immagine: il testo dell'utente non diventa mai markup della pagina. */
  protected readonly preview = computed(() => (this.svg() ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(this.svg()) : ''));

  /** Voci da colorare: le fette nella torta, altrimenti le serie. */
  protected readonly swatches = computed(() => {
    const data = this.data();
    if (!data || !this.svg()) return [];
    const names = this.pie() ? slices(data, this.usedSeries()).map((s) => s.label) : data.series.map((s) => s.name);
    const chosen = this.colors();
    return names.map((name, i) => ({ name, color: chosen[i % PALETTE.length] ?? PALETTE[i % PALETTE.length] })).slice(0, PALETTE.length);
  });

  /** Gli stessi valori del grafico, in tabella. */
  protected readonly table = computed(() => {
    const data = this.data();
    if (!data) return null;
    const lang = this.i18n.lang();
    return {
      names: data.series.map((s) => s.name),
      rows: data.categories.map((c, i) => ({ category: c, cells: data.series.map((s) => (s.values[i] === null ? '—' : formatNumber(s.values[i]!, lang, 4))) })),
    };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    text: this.text, type: this.type, title: this.title, yLabel: this.yLabel, values: this.values,
    legend: this.legend, fromZero: this.fromZero, colors: this.colors, pieSeries: this.pieSeries,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(CHM_DICTIONARIES);
    effect(() => {
      const text = this.text();
      if (!this.isBrowser) return;
      const token = ++this.parseToken;
      if (!text.trim()) {
        this.matrix.set([]);
        return;
      }
      void parseCsv(text, 'auto').then((r) => {
        if (token === this.parseToken) this.matrix.set(r.rows);
      });
    });
  }

  protected setColor(i: number, color: string): void {
    const next = PALETTE.map((c, j) => this.colors()[j] ?? c);
    next[i] = color;
    this.colors.set(next);
  }

  protected example(): void {
    this.text.set(this.i18n.t('chm.example'));
    this.title.set(this.i18n.t('chm.example.title'));
    this.pieSeries.set(0);
  }

  protected clear(): void {
    this.text.set('');
    this.title.set('');
    this.yLabel.set('');
    this.colors.set([]);
    this.pieSeries.set(0);
    this.pngFailed.set(false);
  }

  protected downloadSvg(): void {
    const svg = this.svg();
    if (svg) saveBytes(new TextEncoder().encode(svg), this.i18n.t('chm.file') + '.svg', 'image/svg+xml');
  }

  protected async downloadPng(): Promise<void> {
    const svg = this.svg();
    if (!svg || !this.isBrowser) return;
    const name = this.i18n.t('chm.file') + '.png';
    this.pngFailed.set(false);
    try {
      saveBytes(await renderSvg(svg, { width: CHART_W * 2, height: CHART_H * 2 }, 'png', '#ffffff', 100), name, 'image/png');
    } catch {
      this.pngFailed.set(true);
    }
  }

  private errorText(e: unknown): string {
    if (!(e instanceof ChartError)) throw e;
    return this.i18n.t('chm.err.' + e.code, { v: e.detail });
  }
}
