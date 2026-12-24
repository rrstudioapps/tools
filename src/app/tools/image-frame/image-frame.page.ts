// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { SendTo } from '../../shared/send-to';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { FORMAT_MIME, MAX_FILE_BYTES, inputMime } from '../image-compressor/image-compressor';
import {
  BACKGROUNDS,
  DEFAULT_SETTINGS,
  LIMITS,
  MAX_PIXELS,
  PRESETS,
  SHAPES,
  clampNumber,
  frameLayout,
  isHexColor,
  outputName,
  type Background,
  type ColorKey,
  type FrameSettings,
  type NumberKey,
  type Shape,
} from './image-frame';
import { IMAGE_FRAME_DICTIONARIES } from './image-frame.i18n';
import { drawFrame } from './image-frame.render';
import { SHARE_SCHEMA } from './image-frame.share';

type OutFormat = 'png' | 'jpeg' | 'webp';
const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';
const PREVIEW_SIDE = 900;

@Component({
  selector: 'app-image-frame',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, SendTo, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-frame.page.html',
  styleUrl: './image-frame.page.scss',
})
export class ImageFramePage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly accept = ACCEPT;
  protected readonly limits = LIMITS;
  protected readonly presets = PRESETS;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly settings = signal<FrameSettings>({ ...DEFAULT_SETTINGS });
  protected readonly format = signal<OutFormat>('png');
  private readonly file = signal<File | null>(null);
  /** Copia ridotta dell'immagine per l'anteprima. */
  private readonly source = signal<HTMLCanvasElement | null>(null);
  private readonly original = signal<{ w: number; h: number } | null>(null);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  private token = 0;

  protected readonly fileName = computed(() => this.file()?.name ?? '');
  protected readonly ready = computed(() => this.source() !== null);
  /** Misure del file che si otterrà. */
  protected readonly outputSize = computed(() => {
    const o = this.original();
    if (!o) return '';
    const l = frameLayout(o.w, o.h, this.settings());
    return this.i18n.t('ifr.size', { w: l.width, h: l.height });
  });

  protected readonly shapes = computed<SegmentOption<Shape>[]>(() => SHAPES.map((v) => ({ value: v, label: this.i18n.t('ifr.shape.' + v) })));
  protected readonly backgrounds = computed<SegmentOption<Background>[]>(() => BACKGROUNDS.map((v) => ({ value: v, label: this.i18n.t('ifr.bg.' + v) })));
  protected readonly formats: SegmentOption<OutFormat>[] = [
    { value: 'png', label: 'PNG' },
    { value: 'jpeg', label: 'JPG' },
    { value: 'webp', label: 'WebP' },
  ];

  protected readonly shareState = (): ShareData => ({ ...this.settings(), format: this.format() });

  constructor() {
    this.i18n.register(IMAGE_FRAME_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.token++);
    effect(() => {
      const src = this.source();
      const s = this.settings();
      const flatten = this.format() === 'jpeg';
      const canvas = this.canvasRef()?.nativeElement;
      if (!this.browser || !canvas || !src) return;
      drawFrame(canvas, src, frameLayout(src.width, src.height, s), s, flatten);
    });
  }

  protected patch(p: Partial<FrameSettings>): void {
    this.status.set('');
    this.settings.update((s) => ({ ...s, ...p }));
  }
  protected setNumber(key: NumberKey, value: string): void {
    this.patch({ [key]: clampNumber(key, value, this.settings()[key]) });
  }
  protected setColor(key: ColorKey, value: string): void {
    if (isHexColor(value)) this.patch({ [key]: value });
  }

  protected restoreShared(data: ShareData): void {
    const { format, ...rest } = data;
    // lo schema del link ha già validato tipi e valori
    this.patch(rest as Partial<FrameSettings>);
    if (typeof format === 'string') this.format.set(format as OutFormat);
  }

  protected async onFile(file: File): Promise<void> {
    this.status.set('');
    if (!inputMime(file)) return void this.error.set(this.i18n.t('ifr.err.type', { name: file.name }));
    if (file.size > MAX_FILE_BYTES) return void this.error.set(this.i18n.t('ifr.err.size', { name: file.name }));
    const token = ++this.token;
    this.error.set('');
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      try {
        if (token !== this.token) return;
        if (bmp.width * bmp.height > MAX_PIXELS) return void this.error.set(this.i18n.t('ifr.err.big', { name: file.name }));
        const k = Math.min(1, PREVIEW_SIDE / Math.max(bmp.width, bmp.height));
        const small = document.createElement('canvas');
        small.width = Math.max(1, Math.round(bmp.width * k));
        small.height = Math.max(1, Math.round(bmp.height * k));
        small.getContext('2d')?.drawImage(bmp, 0, 0, small.width, small.height);
        this.file.set(file);
        this.original.set({ w: bmp.width, h: bmp.height });
        this.source.set(small);
      } finally {
        bmp.close();
      }
    } catch {
      if (token === this.token) this.error.set(this.i18n.t('ifr.err.decode', { name: file.name }));
    }
  }

  protected clear(): void {
    this.token++;
    this.file.set(null);
    this.original.set(null);
    this.source.set(null);
    this.error.set('');
    this.status.set('');
  }

  private async render(): Promise<File | null> {
    const file = this.file();
    if (!file) return null;
    const settings = this.settings();
    const mime = FORMAT_MIME[this.format()];
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = document.createElement('canvas');
    try {
      const layout = frameLayout(bmp.width, bmp.height, settings);
      if (layout.width * layout.height > MAX_PIXELS * 2) throw new Error('size');
      drawFrame(canvas, bmp, layout, settings, mime === 'image/jpeg');
      let blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.92));
      // il browser che non sa scrivere il formato richiesto ripiega sul PNG
      if (blob && blob.type !== mime) blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (!blob) throw new Error('encode');
      return new File([blob], outputName(file.name, this.i18n.lang() === 'en' ? 'framed' : 'cornice', blob.type), { type: blob.type });
    } finally {
      bmp.close();
      canvas.width = canvas.height = 0;
    }
  }

  private async produce(): Promise<File | null> {
    if (this.working()) return null;
    this.working.set(true);
    this.error.set('');
    try {
      return await this.render();
    } catch {
      this.error.set(this.i18n.t('ifr.err.render'));
      return null;
    } finally {
      this.working.set(false);
    }
  }

  protected readonly resultFiles = async (): Promise<File[]> => {
    const out = await this.produce();
    return out ? [out] : [];
  };

  protected async download(): Promise<void> {
    const out = await this.produce();
    if (!out) return;
    saveBytes(out, out.name, out.type);
    this.status.set(this.i18n.t('ifr.done', { name: out.name }));
  }
}
