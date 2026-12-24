// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { formatNumber } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LIMITS, MAX_FILE_BYTES, MAX_FRAMES, GifDecodeError, baseName, decodeGif, frameName, pickFrames, sheetLayout, startTimes, timingsCsv,
  type Gif,
} from './gif-frame-extractor';
import { GFE_DICTIONARIES } from './gif-frame-extractor.i18n';
import { SHARE_SCHEMA } from './gif-frame-extractor.share';

type Background = 'transparent' | 'white' | 'black';

const THUMB = 160;
/** Anteprime mostrate per volta. */
const PAGE = 60;

@Component({
  selector: 'app-gif-frame-extractor',
  imports: [CopyButton, FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gif-frame-extractor.page.html',
  styleUrl: './gif-frame-extractor.page.scss',
})
export class GifFrameExtractorPage implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  protected readonly limits = LIMITS;

  protected readonly step = signal(1);
  protected readonly cols = signal(5);
  protected readonly gap = signal(4);
  protected readonly bg = signal<Background>('transparent');

  protected readonly gif = signal<Gif | null>(null);
  private readonly fileName = signal('');
  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly shown = signal(PAGE);
  private readonly thumbs = signal<string[]>([]);
  /** Cambia a ogni caricamento (e alla chiusura): il lavoro avviato prima si abbandona. */
  private generation = 0;

  protected readonly backgrounds = computed<SegmentOption<Background>[]>(() =>
    (['transparent', 'white', 'black'] as const).map((v) => ({ value: v, label: this.i18n.t('gfe.bg.' + v) })),
  );
  private readonly delays = computed(() => this.gif()?.frames.map((f) => f.delayMs) ?? []);
  protected readonly info = computed(() => {
    const g = this.gif();
    if (!g) return '';
    const total = this.delays().reduce((a, b) => a + b, 0);
    const loop = g.loop === null ? this.i18n.t('gfe.loop.once') : g.loop === 0 ? this.i18n.t('gfe.loop.forever') : this.i18n.t('gfe.loop.n', { n: g.loop });
    return this.i18n.t('gfe.info', {
      w: g.width,
      h: g.height,
      n: g.frames.length,
      s: formatNumber(total / 1000, this.i18n.lang(), 2),
      loop,
    });
  });
  protected readonly warning = computed(() => {
    const t = this.gif()?.truncated;
    return t === 'data' ? this.i18n.t('gfe.warn.data') : t === 'limit' ? this.i18n.t('gfe.warn.limit', { max: MAX_FRAMES }) : '';
  });
  protected readonly shortDelay = computed(() => this.delays().some((d) => d < 20));
  private readonly picked = computed(() => pickFrames(this.gif()?.frames.length ?? 0, this.step()));
  protected readonly stepError = computed(() => {
    const s = this.step();
    return Number.isInteger(s) && s >= LIMITS.step.min && s <= LIMITS.step.max ? '' : this.i18n.t('gfe.err.step', { max: LIMITS.step.max });
  });
  protected readonly pickedCount = computed(() => (this.stepError() ? 0 : this.picked().length));
  private readonly sheet = computed(() => {
    const g = this.gif();
    return g && !this.stepError() ? sheetLayout(this.picked().length, g.width, g.height, this.cols(), this.gap()) : null;
  });
  protected readonly sheetError = computed(() => {
    const s = this.sheet();
    return typeof s === 'string' ? this.i18n.t('gfe.err.sheet.' + s) : '';
  });
  protected readonly sheetSize = computed(() => {
    const s = this.sheet();
    return s && typeof s !== 'string' ? this.i18n.t('gfe.sheetSize', { w: s.width, h: s.height }) : '';
  });
  protected readonly items = computed(() => {
    const g = this.gif();
    if (!g) return [];
    const starts = startTimes(this.delays());
    const thumbs = this.thumbs();
    return g.frames.slice(0, this.shown()).map((f, i) => ({
      index: i,
      n: i + 1,
      thumb: thumbs[i] ?? '',
      time: this.i18n.t('gfe.frame.time', { start: starts[i], delay: f.delayMs }),
      meta: this.i18n.t('gfe.frame.meta', { w: f.width, h: f.height, x: f.left, y: f.top, d: f.disposal }),
    }));
  });
  protected readonly more = computed(() => Math.max(0, (this.gif()?.frames.length ?? 0) - this.shown()));
  protected readonly csv = computed(() => this.buildCsv());

  // ---- link condivisibile: solo impostazioni ----
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ step: this.step(), cols: this.cols(), gap: this.gap(), bg: this.bg() });
  /** I dati arrivano già validati dallo schema. */
  protected restoreShared(d: ShareData): void {
    if (d['step'] !== undefined) this.step.set(d['step'] as number);
    if (d['cols'] !== undefined) this.cols.set(d['cols'] as number);
    if (d['gap'] !== undefined) this.gap.set(d['gap'] as number);
    if (d['bg'] !== undefined) this.bg.set(d['bg'] as Background);
  }

  constructor() {
    this.i18n.register(GFE_DICTIONARIES);
  }

  ngOnDestroy(): void {
    this.generation++;
  }

  protected setNumber(key: 'step' | 'cols' | 'gap', raw: string): void {
    this[key].set(raw.trim() === '' ? NaN : Number(raw));
    this.status.set('');
  }

  protected showMore(): void {
    this.shown.update((n) => n + PAGE);
    void this.makeThumbs(this.generation);
  }

  protected async onFile(file: File): Promise<void> {
    const generation = ++this.generation;
    this.gif.set(null);
    this.thumbs.set([]);
    this.shown.set(PAGE);
    this.error.set('');
    this.status.set('');
    this.working.set(false);
    if (file.size > MAX_FILE_BYTES) {
      this.loading.set(false);
      this.error.set(this.i18n.t('gfe.err.file', { max: MAX_FILE_BYTES / 1024 / 1024 }));
      return;
    }
    this.loading.set(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // lascia comparire il messaggio di caricamento prima del lavoro sincrono
      await new Promise((r) => setTimeout(r));
      if (generation !== this.generation) return;
      this.gif.set(decodeGif(bytes));
      this.fileName.set(file.name);
      await this.makeThumbs(generation);
    } catch (e) {
      if (generation === this.generation) {
        const code = e instanceof GifDecodeError ? e.code : 'read';
        this.error.set(this.i18n.t('gfe.err.' + code, { name: file.name }));
      }
    }
    if (generation === this.generation) this.loading.set(false);
  }

  /** Canvas con il fotogramma `index` alle misure originali. */
  private frameCanvas(gif: Gif, index: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = gif.width;
    canvas.height = gif.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.putImageData(new ImageData(new Uint8ClampedArray(gif.frames[index].rgba), gif.width, gif.height), 0, 0);
    return canvas;
  }

  private async makeThumbs(generation: number): Promise<void> {
    const g = this.gif();
    if (!g) return;
    const scale = Math.min(1, THUMB / Math.max(g.width, g.height));
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(g.width * scale));
    small.height = Math.max(1, Math.round(g.height * scale));
    const ctx = small.getContext('2d');
    if (!ctx) return;
    const limit = Math.min(g.frames.length, this.shown());
    const thumbs = [...this.thumbs()];
    for (let i = thumbs.length; i < limit; i++) {
      ctx.clearRect(0, 0, small.width, small.height);
      ctx.drawImage(this.frameCanvas(g, i), 0, 0, small.width, small.height);
      thumbs.push(small.toDataURL('image/png'));
      if (thumbs.length % 10 === 0 || thumbs.length === limit) {
        this.thumbs.set([...thumbs]);
        await new Promise((r) => setTimeout(r));
        if (generation !== this.generation) return;
      }
    }
  }

  private async png(canvas: HTMLCanvasElement): Promise<Blob> {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('encode');
    return blob;
  }

  private base(): string {
    return baseName(this.fileName(), this.i18n.t('gfe.fallbackName'));
  }

  private buildCsv(): string {
    const header = [this.i18n.t('gfe.csv.frame'), this.i18n.t('gfe.csv.start'), this.i18n.t('gfe.csv.delay')];
    return timingsCsv(this.delays(), header, this.i18n.lang() === 'it' ? ';' : ',');
  }

  /** Esegue un'esportazione: una alla volta, abbandonata se intanto cambia il file. */
  private async run(job: (gif: Gif, stale: () => boolean) => Promise<string | null>): Promise<void> {
    const g = this.gif();
    if (!g || this.working()) return;
    const generation = this.generation;
    const stale = () => generation !== this.generation;
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    try {
      const name = await job(g, stale);
      if (name && !stale()) this.status.set(this.i18n.t('gfe.done', { name }));
    } catch {
      if (!stale()) this.error.set(this.i18n.t('gfe.err.export'));
    } finally {
      if (!stale()) this.working.set(false);
    }
  }

  protected downloadOne(index: number): void {
    void this.run(async (g, stale) => {
      const name = frameName(this.base(), index, g.frames.length);
      const blob = await this.png(this.frameCanvas(g, index));
      if (stale()) return null;
      saveBytes(blob, name, 'image/png');
      return name;
    });
  }

  protected downloadZip(): void {
    const indices = this.picked();
    void this.run(async (g, stale) => {
      const { zipSync, strToU8 } = await import('fflate');
      const base = this.base();
      const zipName = `${base}-${this.i18n.t('gfe.zipSuffix')}.zip`;
      const files: Record<string, Uint8Array> = { [this.i18n.t('gfe.csvName')]: strToU8(this.buildCsv()) };
      for (const i of indices) {
        if (stale()) return null;
        const blob = await this.png(this.frameCanvas(g, i));
        files[frameName(base, i, g.frames.length)] = new Uint8Array(await blob.arrayBuffer());
      }
      if (stale()) return null;
      saveBytes(zipSync(files, { level: 0 }), zipName, 'application/zip');
      return zipName;
    });
  }

  protected downloadSheet(): void {
    const sheet = this.sheet();
    if (!sheet || typeof sheet === 'string') return;
    const indices = this.picked();
    const bg = this.bg();
    void this.run(async (g, stale) => {
      const canvas = document.createElement('canvas');
      canvas.width = sheet.width;
      canvas.height = sheet.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      if (bg !== 'transparent') {
        ctx.fillStyle = bg === 'white' ? '#ffffff' : '#000000';
        ctx.fillRect(0, 0, sheet.width, sheet.height);
      }
      indices.forEach((frame, i) => ctx.drawImage(this.frameCanvas(g, frame), sheet.cells[i].x, sheet.cells[i].y));
      const blob = await this.png(canvas);
      if (stale()) return null;
      const name = `${this.base()}-${this.i18n.t('gfe.sheetSuffix')}.png`;
      saveBytes(blob, name, 'image/png');
      return name;
    });
  }
}
