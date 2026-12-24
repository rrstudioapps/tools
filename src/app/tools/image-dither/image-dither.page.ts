// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_FILE_BYTES, inputMime } from '../image-compressor/image-compressor';
import {
  ALGORITHMS,
  DEFAULT_SETTINGS,
  LIMITS,
  MAX_SOURCE_PIXELS,
  PALETTES,
  clampNumber,
  dither,
  outputName,
  paletteFor,
  toHex,
  workSize,
  type Algorithm,
  type DitherSettings,
  type NumberKey,
  type PaletteId,
} from './image-dither';
import { IMAGE_DITHER_DICTIONARIES } from './image-dither.i18n';
import { SHARE_SCHEMA } from './image-dither.share';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';

interface Result {
  width: number;
  height: number;
  /** Misure del file che si scarica. */
  outWidth: number;
  outHeight: number;
  /** Colori della tavolozza (vuoto per quella web, che ne ha troppi da elencare). */
  swatches: string[];
}

@Component({
  selector: 'app-image-dither',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-dither.page.html',
  styleUrl: './image-dither.page.scss',
})
export class ImageDitherPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly accept = ACCEPT;
  protected readonly limits = LIMITS;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly settings = signal<DitherSettings>({ ...DEFAULT_SETTINGS });
  private readonly source = signal<ImageBitmap | null>(null);
  protected readonly fileName = signal('');
  protected readonly result = signal<Result | null>(null);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  private token = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly ready = computed(() => this.source() !== null);
  protected readonly algorithms = computed<SegmentOption<Algorithm>[]>(() => ALGORITHMS.map((v) => ({ value: v, label: this.i18n.t('idt.algo.' + v) })));
  protected readonly palettes = computed<SegmentOption<PaletteId>[]>(() => PALETTES.map((v) => ({ value: v, label: this.i18n.t('idt.pal.' + v) })));
  protected readonly sizeText = computed(() => {
    const r = this.result();
    return r ? this.i18n.t('idt.size', { w: r.width, h: r.height, ow: r.outWidth, oh: r.outHeight }) : '';
  });

  protected readonly shareState = (): ShareData => ({ ...this.settings() });

  constructor() {
    this.i18n.register(IMAGE_DITHER_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.token++;
      clearTimeout(this.timer);
      this.source()?.close();
    });
    effect((onCleanup) => {
      const src = this.source();
      const s = this.settings();
      const canvas = this.canvasRef()?.nativeElement;
      if (!this.browser || !canvas || !src) return;
      // un attimo di attesa: trascinando i cursori non si ricalcola a ogni passo
      this.timer = setTimeout(() => untracked(() => this.draw(canvas, src, s)), 60);
      onCleanup(() => clearTimeout(this.timer));
    });
  }

  private draw(canvas: HTMLCanvasElement, src: ImageBitmap, s: DitherSettings): void {
    try {
      const size = workSize(src.width, src.height, s.pixel);
      canvas.width = size.width;
      canvas.height = size.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, 0, 0, size.width, size.height);
      const image = ctx.getImageData(0, 0, size.width, size.height);
      const palette = paletteFor(s.palette, image.data, s.colors);
      image.data.set(dither(image.data, size.width, size.height, s.algorithm, s.palette, palette));
      ctx.putImageData(image, 0, 0);
      this.result.set({
        ...size,
        outWidth: s.upscale ? src.width : size.width,
        outHeight: s.upscale ? src.height : size.height,
        swatches: s.palette === 'web' ? [] : palette.map(toHex),
      });
    } catch {
      this.result.set(null);
      this.error.set(this.i18n.t('idt.err.render'));
    }
    this.working.set(false);
  }

  protected patch(p: Partial<DitherSettings>): void {
    const current = this.settings();
    // nessun cambiamento: il risultato mostrato resta valido
    if (Object.entries(p).every(([k, v]) => current[k as keyof DitherSettings] === v)) return;
    this.status.set('');
    this.error.set('');
    if (this.ready()) this.working.set(true);
    this.settings.set({ ...current, ...p });
  }
  protected setNumber(key: NumberKey, value: string): void {
    this.patch({ [key]: clampNumber(key, value, this.settings()[key]) });
  }

  protected restoreShared(data: ShareData): void {
    // lo schema del link ha già validato tipi e valori
    this.patch(data as Partial<DitherSettings>);
  }

  protected async onFile(file: File): Promise<void> {
    if (!this.browser) return;
    this.status.set('');
    if (!inputMime(file)) return void this.error.set(this.i18n.t('idt.err.type', { name: file.name }));
    if (file.size > MAX_FILE_BYTES) return void this.error.set(this.i18n.t('idt.err.size', { name: file.name }));
    const token = ++this.token;
    this.error.set('');
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (token !== this.token) return bmp.close();
      if (bmp.width * bmp.height > MAX_SOURCE_PIXELS) {
        bmp.close();
        return void this.error.set(this.i18n.t('idt.err.big', { name: file.name }));
      }
      this.source()?.close();
      this.fileName.set(file.name);
      this.result.set(null);
      this.working.set(true);
      this.source.set(bmp);
    } catch {
      if (token === this.token) this.error.set(this.i18n.t('idt.err.decode', { name: file.name }));
    }
  }

  protected clear(): void {
    this.token++;
    this.source()?.close();
    this.source.set(null);
    this.fileName.set('');
    this.result.set(null);
    this.working.set(false);
    this.error.set('');
    this.status.set('');
  }

  protected async download(): Promise<void> {
    const small = this.canvasRef()?.nativeElement;
    const r = this.result();
    if (!small || !r || this.working()) return;
    const name = outputName(this.fileName(), this.i18n.lang() === 'en' ? 'dithered' : 'dithering');
    const canvas = document.createElement('canvas');
    canvas.width = r.outWidth;
    canvas.height = r.outHeight;
    try {
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, 0, 0, r.outWidth, r.outHeight);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('encode');
      saveBytes(blob, name, 'image/png');
      this.status.set(this.i18n.t('idt.done', { name }));
    } catch {
      this.error.set(this.i18n.t('idt.err.render'));
    } finally {
      canvas.width = canvas.height = 0;
    }
  }
}
