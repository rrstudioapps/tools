// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, PLATFORM_ID, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { MAX_FILE_BYTES, inputMime } from '../image-compressor/image-compressor';
import {
  DEFAULT_SETTINGS,
  DEFAULT_SIDE,
  FORMAT_MIME,
  LAYOUT_IDS,
  LIMITS,
  MAX_PHOTOS,
  MAX_SIDE,
  MIN_PHOTOS,
  MIN_SIDE,
  PREVIEW_SIDE,
  RATIO_IDS,
  availableLayouts,
  canvasSize,
  clampInt,
  effectiveLayout,
  extensionFor,
  isHexColor,
  isLayoutId,
  isRatioId,
  moveItem,
  type CollageSettings,
  type ExportFormat,
  type FitMode,
  type LayoutId,
  type RatioId,
} from './photo-collage';
import { drawPreview, exportCollage, loadBitmap } from './photo-collage-render';
import { PHOTO_COLLAGE_DICTIONARIES } from './photo-collage.i18n';
import { SHARE_SCHEMA } from './photo-collage.share';

interface Photo {
  id: number;
  name: string;
  size: number;
  bitmap: ImageBitmap;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';

@Component({
  selector: 'app-photo-collage',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './photo-collage.page.html',
  styleUrl: './photo-collage.page.scss',
})
export class PhotoCollagePage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly accept = ACCEPT;
  protected readonly maxPhotos = MAX_PHOTOS;
  protected readonly minPhotos = MIN_PHOTOS;
  protected readonly limits = LIMITS;
  protected readonly minSide = MIN_SIDE;
  protected readonly maxSide = MAX_SIDE;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly photos = signal<Photo[]>([]);
  protected readonly settings = signal<CollageSettings>({ ...DEFAULT_SETTINGS });
  protected readonly format = signal<ExportFormat>('png');
  protected readonly quality = signal(90);
  protected readonly side = signal(DEFAULT_SIDE);
  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly announce = signal('');

  private nextId = 1;

  protected readonly count = computed(() => this.photos().length);
  protected readonly ready = computed(() => this.count() >= MIN_PHOTOS);
  protected readonly layouts = computed(() => availableLayouts(this.count()));
  protected readonly activeLayout = computed(() => effectiveLayout(this.settings().layout, this.count()));
  protected readonly layoutOptions = computed<SegmentOption<LayoutId>[]>(() =>
    LAYOUT_IDS.filter((l) => this.layouts().includes(l)).map((l) => ({ value: l, label: this.i18n.t('pcol.layout.' + l) })),
  );
  protected readonly ratioOptions = computed<SegmentOption<RatioId>[]>(() => RATIO_IDS.map((r) => ({ value: r, label: r === 'a4' ? 'A4' : r })));
  protected readonly fitOptions = computed<SegmentOption<FitMode>[]>(() => [
    { value: 'fill', label: this.i18n.t('pcol.fit.fill') },
    { value: 'contain', label: this.i18n.t('pcol.fit.contain') },
  ]);
  protected readonly formatOptions: SegmentOption<ExportFormat>[] = [
    { value: 'png', label: 'PNG' },
    { value: 'jpeg', label: 'JPG' },
    { value: 'webp', label: 'WebP' },
  ];
  protected readonly qualityOn = computed(() => this.format() !== 'png');
  protected readonly outSize = computed(() => {
    const c = canvasSize(this.settings().ratio, this.side());
    return `${c.w} × ${c.h}`;
  });

  protected readonly shareState = (): ShareData => {
    const s = this.settings();
    return { layout: s.layout, ratio: s.ratio, gap: s.gap, radius: s.radius, bg: s.bg, fit: s.fit, format: this.format(), quality: this.quality(), side: this.side() };
  };

  constructor() {
    this.i18n.register(PHOTO_COLLAGE_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.photos().forEach((p) => p.bitmap.close()));
    // anteprima: si ridisegna a ogni cambio di foto o impostazioni
    effect(() => {
      const list = this.photos();
      const s = this.settings();
      const canvas = this.canvasRef()?.nativeElement;
      if (!this.browser || !canvas || list.length === 0) return;
      untracked(() => drawPreview(canvas, list.map((p) => p.bitmap), s, PREVIEW_SIDE));
    });
  }

  protected size(bytes: number): string {
    return formatBytes(bytes, this.i18n.lang());
  }

  // ---- foto ----
  protected async onFiles(files: File[]): Promise<void> {
    if (files.length === 0) return;
    this.error.set('');
    this.status.set('');
    const free = MAX_PHOTOS - this.photos().length;
    if (free <= 0) {
      this.error.set(this.i18n.t('pcol.err.max', { max: MAX_PHOTOS }));
      return;
    }
    const errors: string[] = [];
    if (files.length > free) errors.push(this.i18n.t('pcol.err.max', { max: MAX_PHOTOS }));
    this.loading.set(true);
    const added: Photo[] = [];
    for (const file of files.slice(0, free)) {
      if (!inputMime(file)) {
        errors.push(this.i18n.t('pcol.err.type', { name: file.name }));
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        errors.push(this.i18n.t('pcol.err.big', { name: file.name }));
        continue;
      }
      try {
        added.push({ id: this.nextId++, name: file.name, size: file.size, bitmap: await loadBitmap(file) });
      } catch {
        errors.push(this.i18n.t('pcol.err.decode', { name: file.name }));
      }
    }
    this.loading.set(false);
    // due aggiunte insieme (trascina e incolla) non devono superare il massimo
    added.splice(Math.max(0, MAX_PHOTOS - this.photos().length)).forEach((p) => p.bitmap.close());
    if (added.length > 0) this.photos.update((l) => [...l, ...added]);
    if (errors.length > 0) this.error.set(errors.join(' '));
  }

  /** Incolla immagini dagli appunti (Ctrl/⌘+V), tranne quando si scrive in un campo di testo. */
  @HostListener('window:paste', ['$event'])
  protected onPaste(e: ClipboardEvent): void {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text'))) return;
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) {
      e.preventDefault();
      void this.onFiles(files);
    }
  }

  protected remove(p: Photo): void {
    p.bitmap.close();
    this.photos.update((l) => l.filter((x) => x.id !== p.id));
    this.announce.set(this.i18n.t('pcol.removed', { name: p.name }));
    this.status.set('');
  }

  protected move(index: number, delta: number): void {
    const list = this.photos();
    const to = Math.min(list.length - 1, Math.max(0, index + delta));
    if (to === index) return;
    this.photos.set(moveItem(list, index, delta));
    this.announce.set(this.i18n.t('pcol.moved', { name: list[index].name, pos: to + 1, total: list.length }));
  }

  protected clear(): void {
    this.photos().forEach((p) => p.bitmap.close());
    this.photos.set([]);
    this.error.set('');
    this.status.set('');
    this.announce.set('');
  }

  // ---- impostazioni ----
  protected patch(p: Partial<CollageSettings>): void {
    this.settings.update((s) => ({ ...s, ...p }));
  }
  protected setLayout(v: LayoutId): void {
    this.patch({ layout: v });
  }
  protected setRatio(v: RatioId): void {
    this.patch({ ratio: v });
  }
  protected setFit(v: FitMode): void {
    this.patch({ fit: v });
  }
  protected setGap(v: string): void {
    this.patch({ gap: clampInt(v, LIMITS.gap.min, LIMITS.gap.max, DEFAULT_SETTINGS.gap) });
  }
  protected setRadius(v: string): void {
    this.patch({ radius: clampInt(v, LIMITS.radius.min, LIMITS.radius.max, DEFAULT_SETTINGS.radius) });
  }
  protected setBg(v: string): void {
    if (isHexColor(v)) this.patch({ bg: v });
  }
  protected setQuality(v: string): void {
    this.quality.set(clampInt(v, LIMITS.quality.min, LIMITS.quality.max, 90));
  }
  protected setSide(v: string): void {
    this.side.set(clampInt(v, MIN_SIDE, MAX_SIDE, DEFAULT_SIDE));
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const next = { ...this.settings() };
    if (isLayoutId(s['layout'])) next.layout = s['layout'];
    if (isRatioId(s['ratio'])) next.ratio = s['ratio'];
    if (typeof s['gap'] === 'number') next.gap = clampInt(s['gap'], LIMITS.gap.min, LIMITS.gap.max, next.gap);
    if (typeof s['radius'] === 'number') next.radius = clampInt(s['radius'], LIMITS.radius.min, LIMITS.radius.max, next.radius);
    if (typeof s['bg'] === 'string' && isHexColor(s['bg'])) next.bg = s['bg'];
    if (s['fit'] === 'fill' || s['fit'] === 'contain') next.fit = s['fit'];
    this.settings.set(next);
    if (s['format'] === 'png' || s['format'] === 'jpeg' || s['format'] === 'webp') this.format.set(s['format']);
    if (typeof s['quality'] === 'number') this.setQuality(String(s['quality']));
    if (typeof s['side'] === 'number') this.setSide(String(s['side']));
  }

  // ---- esportazione ----
  protected async download(): Promise<void> {
    if (!this.ready() || this.working()) return;
    this.working.set(true);
    this.error.set('');
    this.status.set(this.i18n.t('pcol.working'));
    try {
      const blob = await exportCollage(this.photos().map((p) => p.bitmap), this.settings(), this.side(), FORMAT_MIME[this.format()], this.quality());
      saveBytes(blob, 'collage.' + extensionFor(blob.type), blob.type);
      this.status.set(this.i18n.t('pcol.done', { size: this.size(blob.size), dims: this.outSize() }));
    } catch {
      this.status.set('');
      this.error.set(this.i18n.t('pcol.err.export'));
    } finally {
      this.working.set(false);
    }
  }
}
