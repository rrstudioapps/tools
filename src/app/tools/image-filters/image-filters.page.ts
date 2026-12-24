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
import { SendTo } from '../../shared/send-to';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { FORMAT_MIME, MAX_FILES, MAX_FILE_BYTES, inputMime } from '../image-compressor/image-compressor';
import { outputNames } from '../image-watermark/image-watermark';
import { DEFAULT_SETTINGS, FILTER_KEYS, LIMITS, MAX_PIXELS, applyFilters, clampSetting, flattenWhite, isNeutral, type FilterKey, type FilterSettings } from './image-filters';
import { FilterClient, FilterWorkerError } from './image-filters-client';
import { IMAGE_FILTERS_DICTIONARIES } from './image-filters.i18n';
import { SHARE_SCHEMA } from './image-filters.share';

type OutFormat = 'original' | 'png' | 'jpeg' | 'webp';
const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';
const SAFE_ORIGINAL = ['image/jpeg', 'image/png', 'image/webp'];
const PREVIEW_SIDE = 800;

interface Item {
  id: number;
  file: File;
}

/** Decodifica un'immagine (orientamento EXIF applicato) su un canvas, ridotta se supera `maxSide`. */
async function readPixels(file: Blob, maxSide: number): Promise<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; data: ImageData }> {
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
    return { canvas, ctx, data: ctx.getImageData(0, 0, canvas.width, canvas.height) };
  } finally {
    bmp.close();
  }
}

@Component({
  selector: 'app-image-filters',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, SendTo, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-filters.page.html',
  styleUrl: './image-filters.page.scss',
})
export class ImageFiltersPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly beforeRef = viewChild<ElementRef<HTMLCanvasElement>>('before');
  private readonly afterRef = viewChild<ElementRef<HTMLCanvasElement>>('after');

  protected readonly accept = ACCEPT;
  protected readonly maxFiles = MAX_FILES;
  protected readonly keys = FILTER_KEYS;
  protected readonly limits = LIMITS;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly settings = signal<FilterSettings>({ ...DEFAULT_SETTINGS });
  protected readonly format = signal<OutFormat>('original');
  protected readonly quality = signal(90);
  protected readonly items = signal<Item[]>([]);
  protected readonly selectedId = signal<number | null>(null);
  private readonly source = signal<ImageData | null>(null);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly notice = signal('');
  protected readonly status = signal('');

  private readonly client = new FilterClient();
  private nextId = 1;
  private token = 0;
  private frame = 0;
  private destroyed = false;

  protected readonly neutral = computed(() => isNeutral(this.settings()));
  protected readonly formats = computed<SegmentOption<OutFormat>[]>(() => [
    { value: 'original', label: this.i18n.t('ifl.format.original') },
    { value: 'png', label: 'PNG' },
    { value: 'jpeg', label: 'JPG' },
    { value: 'webp', label: 'WebP' },
  ]);

  protected readonly shareState = (): ShareData => ({ ...this.settings(), format: this.format(), quality: this.quality() });

  constructor() {
    this.i18n.register(IMAGE_FILTERS_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.client.dispose();
      this.token++;
      if (this.frame) cancelAnimationFrame(this.frame);
    });
    // l'originale si disegna quando cambia l'immagine scelta
    effect(() => {
      const src = this.source();
      const canvas = this.beforeRef()?.nativeElement;
      if (!this.browser || !canvas) return;
      // senza sorgente (lettura in corso o fallita) non deve restare l'immagine di prima
      if (!src) return void (canvas.width = canvas.height = 0);
      canvas.width = src.width;
      canvas.height = src.height;
      canvas.getContext('2d')?.putImageData(src, 0, 0);
    });
    // il risultato segue i cursori, al massimo una volta per fotogramma
    effect(() => {
      const src = this.source();
      const s = this.settings();
      const canvas = this.afterRef()?.nativeElement;
      if (!this.browser || !canvas) return;
      untracked(() => {
        if (this.frame) cancelAnimationFrame(this.frame);
        if (!src) return void (canvas.width = canvas.height = 0);
        this.frame = requestAnimationFrame(() => {
          this.frame = 0;
          const out = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
          applyFilters(out.data, out.width, out.height, s);
          canvas.width = out.width;
          canvas.height = out.height;
          canvas.getContext('2d')?.putImageData(out, 0, 0);
        });
      });
    });
  }

  protected setFilter(key: FilterKey, value: string): void {
    this.status.set('');
    this.settings.update((s) => ({ ...s, [key]: clampSetting(key, value, s[key]) }));
  }
  protected reset(): void {
    this.status.set('');
    this.settings.set({ ...DEFAULT_SETTINGS });
  }
  protected setQuality(v: string): void {
    const n = Math.round(Number(v));
    if (Number.isFinite(n)) this.quality.set(Math.min(100, Math.max(10, n)));
  }

  protected restoreShared(data: ShareData): void {
    this.settings.update((s) => {
      const next = { ...s };
      for (const k of FILTER_KEYS) next[k] = clampSetting(k, data[k], s[k]);
      return next;
    });
    if (typeof data['format'] === 'string') this.format.set(data['format'] as OutFormat);
    if (typeof data['quality'] === 'number') this.quality.set(data['quality']);
  }

  protected async onFiles(list: File[]): Promise<void> {
    let badType = 0;
    let tooBig = 0;
    let tooMany = 0;
    const added: Item[] = [];
    const room = MAX_FILES - this.items().length;
    for (const file of list) {
      if (!inputMime(file)) badType++;
      else if (file.size > MAX_FILE_BYTES) tooBig++;
      else if (added.length >= room) tooMany++;
      else added.push({ id: this.nextId++, file });
    }
    const msgs: string[] = [];
    if (badType) msgs.push(this.i18n.t('ifl.err.type', { n: badType }));
    if (tooBig) msgs.push(this.i18n.t('ifl.err.size', { n: tooBig }));
    if (tooMany) msgs.push(this.i18n.t('ifl.err.count', { n: tooMany, max: MAX_FILES }));
    this.notice.set(msgs.join(' '));
    this.status.set('');
    if (added.length === 0) return;
    this.items.update((l) => [...l, ...added]);
    if (this.selectedId() === null) await this.select(added[0].id);
  }

  protected async select(id: number): Promise<void> {
    const item = this.items().find((i) => i.id === id);
    if (!item) return;
    this.selectedId.set(id);
    const token = ++this.token;
    this.error.set('');
    this.source.set(null);
    try {
      const { data } = await readPixels(item.file, PREVIEW_SIDE);
      if (token === this.token) this.source.set(data);
    } catch (e) {
      if (token === this.token) this.error.set(this.fileError(e, item.file.name));
    }
  }

  protected async remove(item: Item): Promise<void> {
    const rest = this.items().filter((i) => i.id !== item.id);
    this.items.set(rest);
    if (this.selectedId() !== item.id) return;
    this.selectedId.set(null);
    this.token++;
    this.source.set(null);
    this.error.set('');
    if (rest.length) await this.select(rest[0].id);
  }

  protected clearAll(): void {
    this.token++;
    this.items.set([]);
    this.selectedId.set(null);
    this.source.set(null);
    this.notice.set('');
    this.status.set('');
    this.error.set('');
  }

  private fileError(e: unknown, name: string): string {
    return this.i18n.t(e instanceof Error && e.message === 'size' ? 'ifl.err.big' : 'ifl.err.decode', { name });
  }

  private async render(file: File, settings: FilterSettings, format: OutFormat, quality: number): Promise<Blob> {
    const original = inputMime(file);
    const mime = format !== 'original' ? FORMAT_MIME[format] : original && SAFE_ORIGINAL.includes(original) ? original : 'image/png';
    const flatten = mime === 'image/jpeg';
    let { canvas, ctx, data } = await readPixels(file, Infinity);
    try {
      const { width, height } = data;
      data = new ImageData(await this.client.run(data.data as Uint8ClampedArray<ArrayBuffer>, width, height, settings, flatten), width, height);
    } catch (e) {
      if (!(e instanceof FilterWorkerError) || this.destroyed) throw e;
      // senza worker si rilegge l'immagine (i pixel erano stati ceduti) e si calcola qui
      ({ canvas, ctx, data } = await readPixels(file, Infinity));
      applyFilters(data.data, data.width, data.height, settings);
      if (flatten) flattenWhite(data.data);
    }
    ctx.putImageData(data, 0, 0);
    const q = mime === 'image/png' ? undefined : quality / 100;
    let blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, q));
    // il browser che non sa scrivere il formato richiesto ripiega sul PNG
    if (blob && blob.type !== mime) blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error('encode');
    return blob;
  }

  /** Elabora tutti i file; l'errore di uno non ferma gli altri. */
  private async processAll(): Promise<{ name: string; blob: Blob }[]> {
    const list = this.items();
    // le impostazioni del momento del clic valgono per tutti i file
    const settings = this.settings();
    const format = this.format();
    const quality = this.quality();
    const errors: string[] = [];
    const done: { file: File; blob: Blob }[] = [];
    this.error.set('');
    this.notice.set('');
    for (const [n, item] of list.entries()) {
      this.status.set(this.i18n.t('ifl.working', { done: n, total: list.length }));
      // lascia ridisegnare la pagina fra un file e l'altro
      await new Promise((res) => setTimeout(res, 20));
      if (this.destroyed) return [];
      try {
        done.push({ file: item.file, blob: await this.render(item.file, settings, format, quality) });
      } catch (e) {
        errors.push(this.fileError(e, item.file.name));
      }
    }
    if (errors.length) this.error.set(errors.join(' '));
    this.status.set('');
    const names = outputNames(
      done.map((d) => ({ name: d.file.name, mime: d.blob.type })),
      this.i18n.lang() === 'en' ? 'filtered' : 'filtri',
    );
    return done.map((d, i) => ({ name: names[i], blob: d.blob }));
  }

  protected readonly resultFiles = async (): Promise<File[]> => {
    if (this.working()) return [];
    this.working.set(true);
    try {
      return (await this.processAll()).map((o) => new File([o.blob], o.name, { type: o.blob.type }));
    } finally {
      this.working.set(false);
    }
  };

  protected async download(): Promise<void> {
    if (this.working() || this.items().length === 0) return;
    this.working.set(true);
    try {
      const out = await this.processAll();
      if (this.destroyed || out.length === 0) return;
      if (out.length === 1) {
        saveBytes(out[0].blob, out[0].name, out[0].blob.type);
        this.status.set(this.i18n.t('ifl.done.one', { name: out[0].name }));
        return;
      }
      try {
        const { zipSync } = await import('fflate');
        const files: Record<string, Uint8Array> = {};
        for (const o of out) files[o.name] = new Uint8Array(await o.blob.arrayBuffer());
        // le immagini sono già compresse: solo archiviazione
        saveBytes(zipSync(files, { level: 0 }), this.i18n.lang() === 'en' ? 'filtered.zip' : 'filtri.zip', 'application/zip');
        this.status.set(this.i18n.t('ifl.done', { count: out.length }));
      } catch {
        this.error.set(this.i18n.t('ifl.err.zip'));
      }
    } finally {
      this.working.set(false);
    }
  }

  protected size(bytes: number): string {
    return formatBytes(bytes, this.i18n.locale());
  }
}
