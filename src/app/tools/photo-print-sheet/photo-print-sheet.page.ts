// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, computed, effect, inject, signal, viewChild,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { parseDecimal } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  GUIDES, LOW_DPI, MAX_FILE_BYTES, MAX_PIXELS, MAX_ZOOM, PHOTO_PRESETS, PRESETS, SHEET_IDS, computeLayout, cropRect, effectiveDpi,
  sheetFileName, type Guides, type LayoutResult, type PhotoPreset, type SheetId,
} from './photo-print-sheet';
import { PPS_DICTIONARIES } from './photo-print-sheet.i18n';
import { drawSheet, sheetJpeg, sheetPdf } from './photo-print-sheet.render';
import { SHARE_SCHEMA } from './photo-print-sheet.share';

/** Lato maggiore dell'anteprima in pixel. */
const PREVIEW_PX = 900;

@Component({
  selector: 'app-photo-print-sheet',
  imports: [FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './photo-print-sheet.page.html',
  styleUrl: './photo-print-sheet.page.scss',
})
export class PhotoPrintSheetPage implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly sheets = SHEET_IDS;
  protected readonly guideOptions = GUIDES;
  protected readonly maxZoom = MAX_ZOOM;

  protected readonly preset = signal<PhotoPreset>('35x45');
  protected readonly width = signal('35');
  protected readonly height = signal('45');
  protected readonly sheet = signal<SheetId>('10x15');
  protected readonly margin = signal('3');
  protected readonly gap = signal('1');
  protected readonly count = signal('');
  protected readonly guides = signal<Guides>('marks');
  protected readonly zoom = signal(1);
  protected readonly posX = signal(50);
  protected readonly posY = signal(50);

  protected readonly photo = signal<ImageBitmap | null>(null);
  protected readonly fileName = signal('');
  protected readonly loadError = signal<'type' | 'big' | 'decode' | null>(null);
  protected readonly busy = signal(false);
  protected readonly exportFailed = signal(false);

  protected readonly presets = computed<SegmentOption<PhotoPreset>[]>(() =>
    PHOTO_PRESETS.map((value) => ({ value, label: this.i18n.t('pps.preset.' + value) })),
  );

  private readonly size = computed(() => {
    const p = this.preset();
    if (p !== 'custom') return PRESETS[p];
    const lang = this.i18n.lang();
    return { w: parseDecimal(this.width(), lang) ?? NaN, h: parseDecimal(this.height(), lang) ?? NaN };
  });

  protected readonly result = computed<LayoutResult>(() => {
    const lang = this.i18n.lang();
    const count = this.count().trim();
    const { w, h } = this.size();
    return computeLayout({
      sheet: this.sheet(),
      photoW: w,
      photoH: h,
      margin: parseDecimal(this.margin(), lang) ?? NaN,
      gap: parseDecimal(this.gap(), lang) ?? NaN,
      count: count === '' ? null : Number(count),
    });
  });
  protected readonly layout = computed(() => {
    const r = this.result();
    return r.ok ? r.layout : null;
  });
  protected readonly layoutError = computed(() => {
    const r = this.result();
    return r.ok ? null : r.error;
  });

  private readonly crop = computed(() => {
    const photo = this.photo();
    const layout = this.layout();
    if (!photo || !layout) return null;
    const { w, h } = layout.cells[0];
    return cropRect(photo.width, photo.height, w / h, this.zoom(), this.posX(), this.posY());
  });
  protected readonly dpi = computed(() => {
    const crop = this.crop();
    const layout = this.layout();
    return crop && layout ? effectiveDpi(crop.w, layout.cells[0].w) : null;
  });
  protected readonly lowDpi = computed(() => {
    const d = this.dpi();
    return d !== null && d < LOW_DPI;
  });

  protected readonly summary = computed(() => {
    const l = this.layout();
    if (!l) return '';
    return this.i18n.t('pps.summary', {
      count: l.cells.length,
      max: l.capacity,
      cols: l.cols,
      rows: l.rows,
      orientation: this.i18n.t(l.landscape ? 'pps.landscape' : 'pps.portrait'),
    });
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    preset: this.preset(),
    sheet: this.sheet(),
    guides: this.guides(),
    width: this.width(),
    height: this.height(),
    margin: this.margin(),
    gap: this.gap(),
    count: this.count(),
  });

  private loads = 0;
  private destroyed = false;

  constructor() {
    this.i18n.register(PPS_DICTIONARIES);
    effect(() => {
      const el = this.canvas()?.nativeElement;
      const photo = this.photo();
      const crop = this.crop();
      const layout = this.layout();
      const guides = this.guides();
      if (!this.browser || !el || !photo || !crop || !layout) return;
      drawSheet(el, photo, crop, layout, guides, PREVIEW_PX / Math.max(layout.sheetW, layout.sheetH));
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.photo()?.close();
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, string>>;
    if (s['preset']) this.preset.set(s['preset'] as PhotoPreset);
    if (s['sheet']) this.sheet.set(s['sheet'] as SheetId);
    if (s['guides']) this.guides.set(s['guides'] as Guides);
    for (const [key, target] of [['width', this.width], ['height', this.height], ['margin', this.margin], ['gap', this.gap], ['count', this.count]] as const) {
      const v = s[key];
      if (v !== undefined) target.set(v);
    }
  }

  protected async load(file: File): Promise<void> {
    const id = ++this.loads;
    this.loadError.set(null);
    this.exportFailed.set(false);
    if (!file.type.startsWith('image/')) return this.loadError.set('type');
    if (file.size > MAX_FILE_BYTES) return this.loadError.set('big');
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      if (id === this.loads) this.loadError.set('decode');
      return;
    }
    // intanto può essere stata scelta un'altra foto, o la pagina chiusa
    if (this.destroyed || id !== this.loads) return bitmap.close();
    if (bitmap.width * bitmap.height > MAX_PIXELS) {
      bitmap.close();
      return this.loadError.set('big');
    }
    this.photo()?.close();
    this.photo.set(bitmap);
    this.fileName.set(file.name);
    this.zoom.set(1);
    this.posX.set(50);
    this.posY.set(50);
  }

  protected clear(): void {
    this.loads++;
    this.photo()?.close();
    this.photo.set(null);
    this.fileName.set('');
    this.loadError.set(null);
    this.exportFailed.set(false);
  }

  protected async download(kind: 'jpg' | 'pdf'): Promise<void> {
    const photo = this.photo();
    const crop = this.crop();
    const layout = this.layout();
    if (!photo || !crop || !layout || this.busy()) return;
    this.busy.set(true);
    this.exportFailed.set(false);
    const name = sheetFileName(this.i18n.lang(), this.sheet(), kind);
    try {
      const make = kind === 'jpg' ? sheetJpeg : sheetPdf;
      const bytes = await make(photo, crop, layout, this.guides());
      if (!this.destroyed) saveBytes(bytes, name, kind === 'jpg' ? 'image/jpeg' : 'application/pdf');
    } catch {
      this.exportFailed.set(true);
    } finally {
      this.busy.set(false);
    }
  }
}
