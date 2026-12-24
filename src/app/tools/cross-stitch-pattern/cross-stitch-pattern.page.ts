// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, WritableSignal, computed, effect, inject, signal, viewChild, viewChildren,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LIMITS, type Page, type Pattern, SAMPLES, boxDownscale, gridSize, makePattern, sizeCm, splitPages,
} from './cross-stitch-pattern';
import { type ChartStyle, type LegendRow, drawChart, margin, renderPng } from './cross-stitch-pattern.draw';
import { XST_DICTIONARIES } from './cross-stitch-pattern.i18n';
import { SHARE_SCHEMA } from './cross-stitch-pattern.share';

const MAX_BYTES = 30 * 1024 * 1024;
const PRINT_CELL = 16;

type ErrorKey = '' | 'width' | 'colors' | 'count' | 'file' | 'size' | 'empty';

function intIn(text: string, [min, max]: readonly number[]): number | null {
  const n = Number(text.trim());
  return text.trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Foto → un pixel per punto. La foto è ridotta dal browser a pochi pixel per punto, poi mediata. */
async function readGrid(file: Blob, stitches: number): Promise<{ pixels: Uint8ClampedArray; width: number; height: number; reduced: boolean }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    if (bmp.width * bmp.height > LIMITS.pixels) throw new Error('size');
    const grid = gridSize(bmp.width, bmp.height, stitches);
    const canvas = document.createElement('canvas');
    canvas.width = grid.width * SAMPLES;
    canvas.height = grid.height * SAMPLES;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return { ...grid, pixels: boxDownscale(data, grid.width, grid.height, SAMPLES) };
  } finally {
    bmp.close();
  }
}

@Component({
  selector: 'app-cross-stitch-pattern',
  imports: [FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cross-stitch-pattern.page.html',
  styleUrl: './cross-stitch-pattern.page.scss',
})
export class CrossStitchPatternPage implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly preview = viewChild<ElementRef<HTMLCanvasElement>>('preview');
  private readonly sheets = viewChildren<ElementRef<HTMLCanvasElement>>('sheet');

  protected readonly limits = LIMITS;
  protected readonly width = signal('100');
  protected readonly colors = signal('16');
  protected readonly count = signal('14');
  protected readonly style = signal<ChartStyle>('both');
  protected readonly styles = computed<SegmentOption<ChartStyle>[]>(() => [
    { value: 'both', label: this.i18n.t('xst.style.both') },
    { value: 'symbols', label: this.i18n.t('xst.style.symbols') },
    { value: 'colors', label: this.i18n.t('xst.style.colors') },
  ]);
  protected readonly fit = signal(false);
  protected readonly fileName = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<ErrorKey>('');
  protected readonly pattern = signal<Pattern | null>(null);
  protected readonly reduced = signal(false);
  protected readonly pages = signal<Page[]>([]);

  private file: File | null = null;
  private run = 0;
  private wantsPrint = false;

  protected readonly errorText = computed(() => {
    const e = this.error();
    if (!e) return '';
    const range = e === 'width' ? LIMITS.side : e === 'colors' ? LIMITS.colors : LIMITS.count;
    return this.i18n.t('xst.err.' + e, { min: range[0], max: range[1] });
  });

  protected readonly info = computed(() => {
    const p = this.pattern();
    if (!p) return null;
    const lang = this.i18n.lang();
    // il valore è già stato controllato quando è nato lo schema, e ogni modifica lo toglie
    const count = Number(this.count());
    const cm = (n: number) => formatNumber(sizeCm(n, count), lang, 1);
    const stitches = p.threads.reduce((n, t) => n + t.stitches, 0);
    return {
      grid: this.i18n.t('xst.info.grid', { w: p.width, h: p.height, n: stitches, c: p.threads.length }),
      size: this.i18n.t('xst.info.size', { w: cm(p.width), h: cm(p.height), ct: count }),
      rows: p.threads.map((t) => ({ ...t, text: this.i18n.t('xst.legend.stitches', { n: t.stitches }) })),
      alt: this.i18n.t('xst.chart.aria', { w: p.width, h: p.height, c: p.threads.length }),
      pageCount: splitPages(p.width, p.height).length,
    };
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { width: this.width, colors: this.colors, count: this.count, style: this.style };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);

  constructor() {
    this.i18n.register(XST_DICTIONARIES);
    effect(() => {
      const canvas = this.preview()?.nativeElement;
      const p = this.pattern();
      const style = this.style();
      if (!this.browser || !canvas || !p) return;
      const cell = Math.min(14, Math.floor(4000 / Math.max(p.width, p.height)));
      this.paint(canvas, p, { x: 0, y: 0, width: p.width, height: p.height }, cell, style);
    });
    effect(() => {
      const canvases = this.sheets();
      const pages = this.pages();
      const p = this.pattern();
      const style = this.style();
      if (!this.browser || !p || canvases.length === 0 || canvases.length !== pages.length) return;
      canvases.forEach((c, i) => this.paint(c.nativeElement, p, pages[i], PRINT_CELL, style));
      if (this.wantsPrint) {
        this.wantsPrint = false;
        setTimeout(() => window.print());
      }
    });
  }

  ngOnDestroy(): void {
    this.run++;
    this.wantsPrint = false;
  }

  private paint(canvas: HTMLCanvasElement, p: Pattern, page: Page, cell: number, style: ChartStyle): void {
    canvas.width = page.width * cell + margin(cell) + cell;
    canvas.height = page.height * cell + margin(cell) + cell;
    const ctx = canvas.getContext('2d');
    if (ctx) drawChart(ctx, p, page, cell, style);
  }

  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.reset();
  }

  protected edit(field: WritableSignal<string>, value: string): void {
    field.set(value);
    this.reset();
  }

  private reset(): void {
    this.run++;
    this.busy.set(false);
    this.pattern.set(null);
    this.pages.set([]);
    this.error.set('');
  }

  protected load(file: File): void {
    this.reset();
    if (file.size > MAX_BYTES) {
      this.file = null;
      this.fileName.set('');
      this.error.set('size');
      return;
    }
    this.file = file;
    this.fileName.set(file.name);
    void this.generate();
  }

  protected async generate(): Promise<void> {
    this.reset();
    const file = this.file;
    if (!this.browser) return;
    if (!file) return this.error.set('file');
    const width = intIn(this.width(), LIMITS.side);
    const colors = intIn(this.colors(), LIMITS.colors);
    if (width === null) return this.error.set('width');
    if (colors === null) return this.error.set('colors');
    if (intIn(this.count(), LIMITS.count) === null) return this.error.set('count');
    const run = this.run;
    this.busy.set(true);
    try {
      const grid = await readGrid(file, width);
      if (run !== this.run) return;
      const pattern = makePattern(grid.pixels, grid.width, grid.height, colors);
      if (pattern.threads.length === 0) this.error.set('empty');
      else {
        this.pattern.set(pattern);
        this.reduced.set(grid.reduced);
      }
    } catch (e) {
      if (run === this.run) this.error.set(e instanceof Error && e.message === 'size' ? 'size' : 'file');
    } finally {
      if (run === this.run) this.busy.set(false);
    }
  }

  protected print(): void {
    const p = this.pattern();
    if (!p) return;
    if (this.pages().length) return window.print();
    this.wantsPrint = true;
    this.pages.set(splitPages(p.width, p.height));
  }

  protected downloadPng(): void {
    const p = this.pattern();
    const info = this.info();
    if (!p || !info) return;
    const legend: LegendRow[] = info.rows.map((r) => ({ symbol: r.symbol, hex: r.hex, text: `${r.hex} · ${r.text}` }));
    const cell = Math.min(16, Math.floor(4000 / Math.max(p.width, p.height)));
    const name = this.i18n.lang() === 'en' ? 'cross-stitch.png' : 'punto-croce.png';
    renderPng(p, cell, this.style(), legend).toBlob((blob) => {
      if (blob) saveBytes(blob, name, 'image/png');
    }, 'image/png');
  }
}
