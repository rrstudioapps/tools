// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, afterNextRender, computed, effect, inject, signal, untracked } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { SendTo } from '../../shared/send-to';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { ToolHandoff } from '../../shared/tool-handoff';
import {
  FORMAT_MIME,
  MAX_FILES,
  MAX_FILE_BYTES,
  type OutputFormat,
  clampQuality,
  inputMime,
  outputFileName,
  resolveOutputMime,
  uniqueNames,
} from '../image-compressor/image-compressor';
import { detectEncodableFormats } from '../image-compressor/image-processor';
import {
  DEFAULT_SETTINGS,
  type FitMode,
  MAX_PERCENT,
  MAX_SIDE,
  MIN_PERCENT,
  PRESETS,
  type ResizeMode,
  type ResizerSettings,
  clampInt,
  formatDims,
  presetById,
  usesFit,
  validateSettings,
} from './image-resizer';
import { IMAGE_RESIZER_DICTIONARIES } from './image-resizer.i18n';
import { resizeImage } from './image-resizer.process';
import { SHARE_SCHEMA } from './image-resizer.share';

type Status = 'queued' | 'processing' | 'done' | 'error';

interface Item {
  id: number;
  file: File;
  sourceMime: string;
  status: Status;
  /** Chiave i18n dell'errore (solo con status 'error'). */
  error: string;
  srcWidth: number;
  srcHeight: number;
  outWidth: number;
  outHeight: number;
  outBytes: number;
  outMime: string;
  blob: Blob | null;
  resultUrl: string | null;
  outName: string;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';
const DEBOUNCE_MS = 350;

@Component({
  selector: 'app-image-resizer',
  imports: [Icon, PrivacyNote, FileDrop, SendTo, ShareLink, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-resizer.page.html',
  styleUrl: './image-resizer.page.scss',
})
export class ImageResizerPage {
  protected readonly i18n = inject(I18nService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly accept = ACCEPT;
  protected readonly maxFiles = MAX_FILES;
  protected readonly maxSide = MAX_SIDE;
  protected readonly minPercent = MIN_PERCENT;
  protected readonly maxPercent = MAX_PERCENT;

  protected readonly settings = signal<ResizerSettings>({ ...DEFAULT_SETTINGS });
  protected readonly items = signal<Item[]>([]);
  protected readonly supported = signal<ReadonlySet<string>>(new Set(['image/jpeg', 'image/png', 'image/webp']));
  protected readonly notice = signal('');
  protected readonly zipping = signal(false);

  private nextId = 1;
  /** Cambia a ogni modifica delle impostazioni: i risultati di una generazione vecchia si scartano. */
  private generation = 0;
  private running = false;

  protected readonly modes = computed<SegmentOption<ResizeMode>[]>(() => [
    { value: 'pixels', label: this.i18n.t('rsz.mode.pixels') },
    { value: 'percent', label: this.i18n.t('rsz.mode.percent') },
    { value: 'preset', label: this.i18n.t('rsz.mode.preset') },
  ]);
  protected readonly presets = computed(() =>
    PRESETS.map((p) => ({ id: p.id, label: this.i18n.t(`rsz.preset.${p.id}`) })),
  );
  protected readonly fits = computed<{ value: FitMode; label: string }[]>(() => [
    { value: 'cover', label: this.i18n.t('rsz.fit.cover') },
    { value: 'contain', label: this.i18n.t('rsz.fit.contain') },
    { value: 'stretch', label: this.i18n.t('rsz.fit.stretch') },
  ]);
  protected readonly formats = computed(() => {
    const sup = this.supported();
    const list: { value: OutputFormat; label: string }[] = [
      { value: 'original', label: this.i18n.t('rsz.fmt.original') },
      { value: 'jpeg', label: 'JPEG' },
      { value: 'webp', label: 'WebP' },
      { value: 'png', label: 'PNG' },
      { value: 'avif', label: 'AVIF' },
    ];
    return list.filter((f) => f.value === 'original' || sup.has(FORMAT_MIME[f.value]));
  });

  protected readonly fitUsed = computed(() => usesFit(this.settings()));
  /** Il limite di lato lungo dei preset "max" e dei pixel con proporzioni può ingrandire solo se si vuole. */
  protected readonly upscaleUsed = computed(() => {
    const s = this.settings();
    if (s.mode === 'pixels') return s.keepRatio;
    return s.mode === 'preset' && presetById(s.preset)?.kind === 'max';
  });
  protected readonly qualityDisabled = computed(() => this.settings().format === 'png');
  protected readonly backgroundUsed = computed(() => {
    const s = this.settings();
    return s.format === 'jpeg' || s.format === 'original' || (this.fitUsed() && s.fit === 'contain');
  });
  protected readonly errorKey = computed(() => {
    const e = validateSettings(this.settings());
    return e ? `rsz.err.${e}` : '';
  });

  protected readonly doneCount = computed(() => this.items().filter((i) => i.status === 'done').length);
  protected readonly summary = computed(() => {
    const done = this.items().filter((i) => i.status === 'done');
    if (done.length === 0) return null;
    return {
      before: done.reduce((n, i) => n + i.file.size, 0),
      after: done.reduce((n, i) => n + i.outBytes, 0),
    };
  });
  protected readonly statusText = computed(() => {
    const list = this.items();
    if (list.length === 0) return '';
    const done = list.filter((i) => i.status === 'done' || i.status === 'error').length;
    if (done < list.length) return this.i18n.t('rsz.status.progress', { done, total: list.length });
    return this.i18n.t('rsz.status.complete', { count: list.length });
  });

  // ---- stato condiviso (solo impostazioni, mai le immagini) ----
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const s = this.settings();
    return {
      mode: s.mode,
      w: s.width,
      h: s.height,
      keep: s.keepRatio,
      fit: s.fit,
      pct: s.percent,
      preset: s.preset,
      up: s.upscale,
      fmt: s.format,
      q: s.quality,
      bg: s.background,
    };
  };
  protected restoreShared(data: ShareData): void {
    const d = data as Partial<Record<string, unknown>>;
    this.settings.update((s) => ({
      ...s,
      mode: (d['mode'] as ResizeMode | undefined) ?? s.mode,
      width: typeof d['w'] === 'number' ? d['w'] : s.width,
      height: typeof d['h'] === 'number' ? d['h'] : s.height,
      keepRatio: typeof d['keep'] === 'boolean' ? d['keep'] : s.keepRatio,
      fit: (d['fit'] as FitMode | undefined) ?? s.fit,
      percent: typeof d['pct'] === 'number' ? d['pct'] : s.percent,
      preset: typeof d['preset'] === 'string' ? d['preset'] : s.preset,
      upscale: typeof d['up'] === 'boolean' ? d['up'] : s.upscale,
      format: (d['fmt'] as OutputFormat | undefined) ?? s.format,
      quality: typeof d['q'] === 'number' ? d['q'] : s.quality,
      background: typeof d['bg'] === 'string' && /^#[0-9a-fA-F]{6}$/.test(d['bg']) ? d['bg'] : s.background,
    }));
  }

  constructor() {
    this.i18n.register(IMAGE_RESIZER_DICTIONARIES);
    // immagini ricevute da un altro strumento
    const rx = inject(ToolHandoff).take('image-resizer');
    if (rx?.files?.length) afterNextRender(() => this.onFiles(rx.files!));
    inject(DestroyRef).onDestroy(() => {
      this.generation++;
      for (const i of this.items()) this.revoke(i);
    });
    if (this.isBrowser) void detectEncodableFormats().then((s) => this.supported.set(s));
    // Impostazioni cambiate: dopo un breve debounce si rielabora tutto
    effect((onCleanup) => {
      this.settings();
      if (untracked(() => this.items().length) === 0) return;
      const t = setTimeout(() => this.requeueAll(), DEBOUNCE_MS);
      onCleanup(() => clearTimeout(t));
    });
  }

  // ---- impostazioni ----
  private set(p: Partial<ResizerSettings>): void {
    this.settings.update((s) => ({ ...s, ...p }));
  }
  protected setMode(v: ResizeMode): void {
    this.set({ mode: v });
  }
  protected setWidth(v: string): void {
    this.set({ width: v.trim() === '' ? 0 : clampInt(Number(v), 0, MAX_SIDE) });
  }
  protected setHeight(v: string): void {
    this.set({ height: v.trim() === '' ? 0 : clampInt(Number(v), 0, MAX_SIDE) });
  }
  protected setPercent(v: string): void {
    const n = Number(v);
    // fuori intervallo resta com'è e compare l'errore, così chi digita non viene corretto a metà
    if (v.trim() !== '' && Number.isFinite(n)) this.set({ percent: Math.round(n) });
  }
  protected setKeepRatio(v: boolean): void {
    this.set({ keepRatio: v });
  }
  protected setUpscale(v: boolean): void {
    this.set({ upscale: v });
  }
  protected setPreset(v: string): void {
    this.set({ preset: v });
  }
  protected setFit(v: string): void {
    this.set({ fit: v as FitMode });
  }
  protected setFormat(v: string): void {
    this.set({ format: v as OutputFormat });
  }
  protected setQuality(v: string): void {
    this.set({ quality: clampQuality(Number(v)) });
  }
  protected setBackground(v: string): void {
    this.set({ background: v });
  }

  // ---- file ----
  protected onFiles(files: File[]): void {
    let rejectedType = 0;
    let rejectedSize = 0;
    let rejectedCount = 0;
    const added: Item[] = [];
    const room = MAX_FILES - this.items().length;
    for (const file of files) {
      const mime = inputMime(file);
      if (!mime) rejectedType++;
      else if (file.size > MAX_FILE_BYTES) rejectedSize++;
      else if (added.length >= room) rejectedCount++;
      else {
        added.push({
          id: this.nextId++,
          file,
          sourceMime: mime,
          status: 'queued',
          error: '',
          srcWidth: 0,
          srcHeight: 0,
          outWidth: 0,
          outHeight: 0,
          outBytes: 0,
          outMime: '',
          blob: null,
          resultUrl: null,
          outName: '',
        });
      }
    }
    const msgs: string[] = [];
    if (rejectedType) msgs.push(this.i18n.t('rsz.err.type', { n: rejectedType }));
    if (rejectedSize) msgs.push(this.i18n.t('rsz.err.big', { n: rejectedSize }));
    if (rejectedCount) msgs.push(this.i18n.t('rsz.err.count', { n: rejectedCount, max: MAX_FILES }));
    this.notice.set(msgs.join(' '));
    if (added.length === 0) return;
    this.items.update((l) => [...l, ...added]);
    this.refreshNames();
    void this.run();
  }

  protected remove(item: Item): void {
    this.revoke(item);
    this.items.update((l) => l.filter((i) => i.id !== item.id));
    this.refreshNames();
  }

  protected clearAll(): void {
    this.generation++;
    for (const i of this.items()) this.revoke(i);
    this.items.set([]);
    this.notice.set('');
  }

  private revoke(i: Item): void {
    if (i.resultUrl) URL.revokeObjectURL(i.resultUrl);
  }

  private patch(id: number, p: Partial<Item>): void {
    this.items.update((l) => l.map((i) => (i.id === id ? { ...i, ...p } : i)));
  }

  private requeueAll(): void {
    this.generation++;
    this.items.update((l) => l.map((i) => ({ ...i, status: 'queued' as Status })));
    void this.run();
  }

  /** Elabora in sequenza i file in coda (uno alla volta, per contenere la memoria). */
  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const item = this.items().find((i) => i.status === 'queued');
        if (!item) break;
        const gen = this.generation;
        const settings = this.settings();
        if (validateSettings(settings)) {
          // impostazioni non valide: niente da elaborare, i file restano in coda finché non si correggono
          break;
        }
        this.patch(item.id, { status: 'processing' });
        const mime = resolveOutputMime(item.sourceMime, settings.format, this.supported());
        try {
          const r = await resizeImage(item.file, settings, mime);
          if (gen !== this.generation) continue;
          if (!this.items().some((i) => i.id === item.id)) continue;
          if (item.resultUrl) URL.revokeObjectURL(item.resultUrl);
          this.patch(item.id, {
            status: 'done',
            error: '',
            srcWidth: r.srcWidth,
            srcHeight: r.srcHeight,
            outWidth: r.width,
            outHeight: r.height,
            outBytes: r.blob.size,
            outMime: mime,
            blob: r.blob,
            resultUrl: URL.createObjectURL(r.blob),
          });
          this.refreshNames();
        } catch (e) {
          if (gen !== this.generation) continue;
          const key = e instanceof Error && e.message === 'size' ? 'rsz.err.item.size' : 'rsz.err.item';
          this.patch(item.id, { status: 'error', error: key, blob: null });
        }
      }
    } finally {
      this.running = false;
    }
    if (!validateSettings(this.settings()) && this.items().some((i) => i.status === 'queued')) void this.run();
  }

  private refreshNames(): void {
    const list = this.items();
    const names = uniqueNames(list.map((i) => outputFileName(i.file.name, i.outMime || i.sourceMime)));
    if (list.some((i, n) => i.outName !== names[n])) {
      this.items.set(list.map((i, n) => ({ ...i, outName: names[n] })));
    }
  }

  // ---- download ----
  /** I risultati pronti come file, per "Invia a…". */
  protected readonly doneFiles = (): File[] =>
    this.items()
      .filter((i) => i.status === 'done' && i.blob)
      .map((i) => new File([i.blob!], i.outName, { type: i.outMime }));

  protected download(item: Item): void {
    if (item.blob) saveBytes(item.blob, item.outName, item.outMime);
  }

  protected async downloadZip(): Promise<void> {
    const done = this.items().filter((i) => i.status === 'done' && i.blob);
    if (done.length === 0 || this.zipping()) return;
    this.zipping.set(true);
    try {
      const { zipSync } = await import('fflate');
      const files: Record<string, Uint8Array> = {};
      for (const i of done) files[i.outName] = new Uint8Array(await i.blob!.arrayBuffer());
      // immagini già compresse: solo archiviazione
      saveBytes(zipSync(files, { level: 0 }), this.i18n.lang() === 'en' ? 'resized-images.zip' : 'immagini-ridimensionate.zip', 'application/zip');
    } catch {
      this.notice.set(this.i18n.t('rsz.err.zip'));
    } finally {
      this.zipping.set(false);
    }
  }

  // ---- testi per il template ----
  protected size(bytes: number): string {
    return formatBytes(bytes, this.i18n.locale());
  }
  protected dims(w: number, h: number): string {
    return formatDims(w, h);
  }
  protected statusLabel(s: Status): string {
    return this.i18n.t(`rsz.st.${s}`);
  }
  protected formatLabel(mime: string): string {
    return mime.replace('image/', '').toUpperCase();
  }
}
