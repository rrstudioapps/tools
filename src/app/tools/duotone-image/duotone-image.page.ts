// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { MAX_FILE_BYTES, inputMime } from '../image-compressor/image-compressor';
import { MAX_PIXELS, flattenWhite } from '../image-filters/image-filters';
import { isHexColor } from '../image-redact/image-redact';
import {
  DEFAULT_SETTINGS, LIMITS, MIME, MODES, OUT_FORMATS, PRESETS, applyDuotone, clampSetting, outputName,
  type DuotoneSettings, type Mode, type NumericKey, type OutFormat,
} from './duotone-image';
import { DuotoneClient, DuotoneWorkerError } from './duotone-image-client';
import { DTN_DICTIONARIES } from './duotone-image.i18n';
import { SHARE_SCHEMA } from './duotone-image.share';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';
const PREVIEW_SIDE = 900;
type ColorKey = 'shadow' | 'mid' | 'highlight';

/** Decodifica la foto (orientamento EXIF applicato) su un canvas, ridotta se supera `maxSide`. */
async function readPixels(file: Blob, maxSide: number): Promise<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; data: ImageData; width: number; height: number }> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    if (bmp.width * bmp.height > MAX_PIXELS) throw new Error('size');
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * k));
    canvas.height = Math.max(1, Math.round(bmp.height * k));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return { canvas, ctx, data: ctx.getImageData(0, 0, canvas.width, canvas.height), width: bmp.width, height: bmp.height };
  } finally {
    bmp.close();
  }
}

@Component({
  selector: 'app-duotone-image',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './duotone-image.page.html',
  styleUrl: './duotone-image.page.scss',
})
export class DuotoneImagePage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly accept = ACCEPT;
  protected readonly limits = LIMITS;
  protected readonly presets = PRESETS;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly settings = signal<DuotoneSettings>({ ...DEFAULT_SETTINGS });
  protected readonly format = signal<OutFormat>('jpeg');
  protected readonly quality = signal(90);
  protected readonly file = signal<File | null>(null);
  protected readonly size = signal<{ width: number; height: number } | null>(null);
  private readonly source = signal<ImageData | null>(null);
  protected readonly original = signal(false);
  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');

  private readonly client = new DuotoneClient();
  private token = 0;
  private frame = 0;
  private destroyed = false;

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => MODES.map((m) => ({ value: m, label: this.i18n.t('dtn.mode.' + m) })));
  protected readonly formats: SegmentOption<OutFormat>[] = OUT_FORMATS.map((f) => ({ value: f, label: f === 'jpeg' ? 'JPEG' : f === 'png' ? 'PNG' : 'WebP' }));
  protected readonly colorKeys = computed<ColorKey[]>(() => (this.settings().mode === 'tri' ? ['shadow', 'mid', 'highlight'] : ['shadow', 'highlight']));
  protected readonly sliders = computed<NumericKey[]>(() => (this.settings().mode === 'tri' ? ['midpoint', 'brightness', 'contrast', 'intensity'] : ['brightness', 'contrast', 'intensity']));

  protected readonly shareState = (): ShareData => ({ ...this.settings(), format: this.format(), quality: this.quality() });

  constructor() {
    this.i18n.register(DTN_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.token++;
      this.client.dispose();
      if (this.frame) cancelAnimationFrame(this.frame);
    });
    // l'anteprima segue colori e cursori, al massimo una volta per fotogramma
    effect(() => {
      const src = this.source();
      const s = this.settings();
      const original = this.original();
      const canvas = this.canvasRef()?.nativeElement;
      if (!this.browser || !canvas) return;
      untracked(() => {
        if (this.frame) cancelAnimationFrame(this.frame);
        if (!src) return void (canvas.width = canvas.height = 0);
        this.frame = requestAnimationFrame(() => {
          this.frame = 0;
          const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
          if (!original) applyDuotone(out.data, s);
          canvas.width = out.width;
          canvas.height = out.height;
          canvas.getContext('2d')?.putImageData(out, 0, 0);
        });
      });
    });
  }

  protected async onFiles(list: File[]): Promise<void> {
    const file = list[0];
    if (!file) return;
    this.status.set('');
    if (!inputMime(file)) return this.error.set(this.i18n.t('dtn.err.type'));
    if (file.size > MAX_FILE_BYTES) return this.error.set(this.i18n.t('dtn.err.size', { max: MAX_FILE_BYTES / 1024 / 1024 }));
    const token = ++this.token;
    this.error.set('');
    this.loading.set(true);
    try {
      const { data, width, height } = await readPixels(file, PREVIEW_SIDE);
      if (token !== this.token) return;
      this.file.set(file);
      this.size.set({ width, height });
      this.source.set(data);
    } catch (e) {
      if (token === this.token) this.error.set(this.fileError(e, file.name));
    } finally {
      if (token === this.token) this.loading.set(false);
    }
  }

  protected applyPreset(id: string): void {
    const p = PRESETS.find((x) => x.id === id);
    if (p) this.patch({ mode: p.mode, shadow: p.shadow, mid: p.mid, highlight: p.highlight });
  }
  protected isPreset(id: string): boolean {
    const s = this.settings();
    const p = PRESETS.find((x) => x.id === id);
    return !!p && p.mode === s.mode && p.shadow === s.shadow && p.highlight === s.highlight && (p.mode === 'duo' || p.mid === s.mid);
  }
  protected setMode(mode: Mode): void {
    this.patch({ mode });
  }
  protected setColor(key: ColorKey, value: string): void {
    if (isHexColor(value)) this.patch({ [key]: value });
  }
  protected setNumber(key: NumericKey, value: string): void {
    this.patch({ [key]: clampSetting(key, value, this.settings()[key]) });
  }
  protected setInvert(invert: boolean): void {
    this.patch({ invert });
  }
  protected swap(): void {
    const s = this.settings();
    this.patch({ shadow: s.highlight, highlight: s.shadow });
  }
  protected reset(): void {
    this.status.set('');
    this.settings.set({ ...DEFAULT_SETTINGS });
  }
  private patch(change: Partial<DuotoneSettings>): void {
    this.status.set('');
    this.settings.update((s) => ({ ...s, ...change }));
  }
  protected setQuality(v: string): void {
    const n = Math.round(Number(v));
    if (Number.isFinite(n)) this.quality.set(Math.min(100, Math.max(10, n)));
  }
  protected clearAll(): void {
    this.token++;
    this.file.set(null);
    this.size.set(null);
    this.source.set(null);
    this.loading.set(false);
    this.error.set('');
    this.status.set('');
  }

  protected restoreShared(data: ShareData): void {
    // i valori sono già validati dallo schema del link
    const next: Record<string, unknown> = { ...this.settings() };
    for (const key of Object.keys(DEFAULT_SETTINGS)) if (data[key] !== undefined) next[key] = data[key];
    this.settings.set(next as unknown as DuotoneSettings);
    if (OUT_FORMATS.includes(data['format'] as OutFormat)) this.format.set(data['format'] as OutFormat);
    if (typeof data['quality'] === 'number') this.quality.set(data['quality']);
  }

  private fileError(e: unknown, name: string): string {
    return e instanceof Error && e.message === 'size' ? this.i18n.t('dtn.err.big', { max: MAX_PIXELS / 1_000_000 }) : this.i18n.t('dtn.err.decode', { name });
  }

  /** Ricalcola la foto alla risoluzione originale, nel Worker se disponibile. */
  private async render(file: File, settings: DuotoneSettings, mime: string, quality: number): Promise<Blob> {
    const flatten = mime === 'image/jpeg';
    let { canvas, ctx, data } = await readPixels(file, Infinity);
    try {
      const { width, height } = data;
      data = new ImageData(await this.client.run(data.data as Uint8ClampedArray<ArrayBuffer>, width, height, settings, flatten), width, height);
    } catch (e) {
      if (!(e instanceof DuotoneWorkerError) || this.destroyed) throw e;
      // senza worker si rilegge la foto (i pixel erano stati ceduti) e si calcola qui
      ({ canvas, ctx, data } = await readPixels(file, Infinity));
      applyDuotone(data.data, settings);
      if (flatten) flattenWhite(data.data);
    }
    ctx.putImageData(data, 0, 0);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, mime === 'image/png' ? undefined : quality / 100));
    canvas.width = canvas.height = 0;
    // un formato non supportato dal browser ricadrebbe in PNG: meglio dirlo
    if (!blob || blob.type !== mime) throw new Error('encode');
    return blob;
  }

  protected async download(): Promise<void> {
    const file = this.file();
    if (!file || this.working()) return;
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    const format = this.format();
    try {
      const blob = await this.render(file, this.settings(), MIME[format], this.quality());
      if (this.destroyed) return;
      const name = outputName(file.name, this.i18n.lang() === 'en' ? 'duotone' : 'bicromia', format);
      saveBytes(blob, name, blob.type);
      this.status.set(this.i18n.t('dtn.done', { name }));
    } catch {
      this.error.set(this.i18n.t('dtn.err.export'));
    } finally {
      this.working.set(false);
    }
  }
}
