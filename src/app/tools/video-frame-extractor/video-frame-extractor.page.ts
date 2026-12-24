// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LIMITS, MAX_FRAMES, MAX_FRAME_PIXELS, MAX_OUTPUT_BYTES, baseName, clampTime, formatTime, frameName, intervalTimes, outputSize, parseTime, sheetLayout, sheetTimes,
} from './video-frame-extractor';
import { VFE_DICTIONARIES } from './video-frame-extractor.i18n';
import { SHARE_SCHEMA } from './video-frame-extractor.share';

type Mode = 'single' | 'interval' | 'sheet';
type Format = 'png' | 'jpg';
type NumberKey = 'quality' | 'width' | 'every' | 'fps' | 'cols' | 'rows' | 'cell';

interface Shot {
  id: number;
  time: number;
  blob: Blob;
  thumb: string;
  name: string;
  width: number;
  height: number;
}

const MIME = { png: 'image/png', jpg: 'image/jpeg' } as const;
const THUMB = 200;
const TIMEOUT_MS = 15_000;

/** Attende l'evento `event` dopo aver eseguito `start`; rifiuta su errore del video o dopo troppo tempo. */
function waitFor(video: HTMLVideoElement, event: string, start: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      video.removeEventListener(event, good);
      video.removeEventListener('error', bad);
      if (ok) resolve();
      else reject(new Error(event));
    };
    const good = () => done(true);
    const bad = () => done(false);
    const timer = setTimeout(bad, TIMEOUT_MS);
    video.addEventListener(event, good);
    video.addEventListener('error', bad);
    start();
  });
}

@Component({
  selector: 'app-video-frame-extractor',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './video-frame-extractor.page.html',
  styleUrl: './video-frame-extractor.page.scss',
})
export class VideoFrameExtractorPage implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  private readonly player = viewChild<ElementRef<HTMLVideoElement>>('player');
  protected readonly limits = LIMITS;

  protected readonly mode = signal<Mode>('single');
  protected readonly format = signal<Format>('png');
  protected readonly quality = signal(92);
  protected readonly width = signal(0);
  protected readonly time = signal('0:00');
  protected readonly start = signal('');
  protected readonly end = signal('');
  protected readonly every = signal(1);
  protected readonly fps = signal(30);
  protected readonly cols = signal(4);
  protected readonly rows = signal(4);
  protected readonly cell = signal(320);
  protected readonly stamps = signal(true);

  protected readonly url = signal('');
  protected readonly source = signal<{ width: number; height: number; duration: number; name: string } | null>(null);
  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly progress = signal('');
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly shots = signal<Shot[]>([]);
  /** Video fuori pagina usato per estrarre: il lettore visibile resta libero. */
  private worker: HTMLVideoElement | null = null;
  /** Cambia a ogni caricamento, annullamento e alla chiusura: il lavoro avviato prima si abbandona. */
  private generation = 0;
  private nextId = 0;

  protected readonly modes = computed<SegmentOption<Mode>[]>(() =>
    (['single', 'interval', 'sheet'] as const).map((m) => ({ value: m, label: this.i18n.t('vfe.mode.' + m) })),
  );
  protected readonly formats: SegmentOption<Format>[] = [
    { value: 'png', label: 'PNG' },
    { value: 'jpg', label: 'JPG' },
  ];
  private readonly decimal = computed(() => (this.i18n.lang() === 'it' ? ',' : '.'));
  protected readonly info = computed(() => {
    const s = this.source();
    return s ? this.i18n.t('vfe.source', { name: s.name, w: s.width, h: s.height, d: formatTime(s.duration, this.decimal()) }) : '';
  });
  private readonly plan = computed(() => {
    const s = this.source();
    return s ? intervalTimes(this.start(), this.end(), this.every(), s.duration) : null;
  });
  protected readonly planError = computed(() => {
    const p = this.plan();
    return typeof p === 'string' ? this.i18n.t('vfe.err.' + p, { max: MAX_FRAMES }) : '';
  });
  protected readonly planCount = computed(() => {
    const p = this.plan();
    return Array.isArray(p) ? p.length : 0;
  });
  private readonly sheet = computed(() => {
    const s = this.source();
    if (!s) return null;
    const cols = this.cols();
    const rows = this.rows();
    const cell = this.cell();
    if (![[cols, LIMITS.cols], [rows, LIMITS.rows], [cell, LIMITS.cell]].every((p) => this.within(p[0] as number, p[1] as { min: number; max: number }))) return 'settings';
    const size = outputSize(s.width, s.height, cell);
    const layout = sheetLayout(cols, rows, size.width, size.height);
    return layout === 'size' ? 'size' : { ...layout, cellWidth: size.width, cellHeight: size.height };
  });
  protected readonly sheetError = computed(() => {
    const s = this.sheet();
    return typeof s === 'string' ? this.i18n.t('vfe.err.sheet.' + s) : '';
  });
  protected readonly sheetSize = computed(() => {
    const s = this.sheet();
    return s && typeof s !== 'string' ? this.i18n.t('vfe.sheetSize', { w: s.width, h: s.height }) : '';
  });
  protected readonly widthError = computed(() => (this.within(this.width(), LIMITS.width) ? '' : this.i18n.t('vfe.err.width', { max: LIMITS.width.max })));
  protected readonly items = computed(() =>
    this.shots().map((s) => {
      const time = formatTime(s.time, this.decimal());
      return {
        id: s.id,
        thumb: s.thumb,
        ext: s.blob.type === MIME.jpg ? 'JPG' : 'PNG',
        time,
        meta: this.i18n.t('vfe.shot.meta', { w: s.width, h: s.height, kb: formatNumber(Math.ceil(s.blob.size / 1024), this.i18n.lang(), 0) }),
        alt: this.i18n.t('vfe.shot.alt', { time }),
        save: this.i18n.t('vfe.shot.save', { ext: s.blob.type === MIME.jpg ? 'JPG' : 'PNG', time }),
        remove: this.i18n.t('vfe.shot.remove', { time }),
      };
    }),
  );

  /** Istante scelto, oppure null se non è un tempo entro la durata (con un millisecondo di tolleranza). */
  private readonly singleTime = computed(() => {
    const s = this.source();
    const t = parseTime(this.time());
    return s && t !== null && t <= s.duration + 0.001 ? clampTime(t, s.duration) : null;
  });
  protected readonly timeError = computed(() => (this.source() && this.singleTime() === null ? this.i18n.t('vfe.err.time') : ''));

  // ---- link condivisibile: solo impostazioni ----
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    format: this.format(),
    quality: this.quality(),
    width: this.width(),
    start: this.start(),
    end: this.end(),
    every: this.every(),
    fps: this.fps(),
    cols: this.cols(),
    rows: this.rows(),
    cell: this.cell(),
    stamps: this.stamps(),
  });
  /** I dati arrivano già validati dallo schema. */
  protected restoreShared(d: ShareData): void {
    if (d['mode'] !== undefined) this.mode.set(d['mode'] as Mode);
    if (d['format'] !== undefined) this.format.set(d['format'] as Format);
    if (d['start'] !== undefined) this.start.set(d['start'] as string);
    if (d['end'] !== undefined) this.end.set(d['end'] as string);
    for (const key of ['quality', 'width', 'every', 'fps', 'cols', 'rows', 'cell'] as const) {
      if (d[key] !== undefined) this[key].set(d[key] as number);
    }
    if (d['stamps'] !== undefined) this.stamps.set(d['stamps'] as boolean);
  }

  constructor() {
    this.i18n.register(VFE_DICTIONARIES);
  }

  ngOnDestroy(): void {
    this.generation++;
    this.release();
  }

  private within(v: number, r: { min: number; max: number }): boolean {
    return v >= r.min && v <= r.max;
  }

  /** Chiude il video di lavoro e libera l'indirizzo temporaneo. */
  private release(): void {
    this.worker?.removeAttribute('src');
    this.worker?.load();
    this.worker = null;
    const url = this.url();
    if (url) URL.revokeObjectURL(url);
    this.url.set('');
  }

  protected async onFile(file: File): Promise<void> {
    const generation = ++this.generation;
    this.release();
    this.source.set(null);
    this.shots.set([]);
    this.error.set('');
    this.status.set('');
    this.progress.set('');
    this.working.set(false);
    this.loading.set(true);
    const url = URL.createObjectURL(file);
    this.url.set(url);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    this.worker = video;
    try {
      await waitFor(video, 'loadeddata', () => (video.src = url));
      if (generation !== this.generation) return;
      // le registrazioni WebM del browser non dichiarano la durata: saltare oltre la fine la fa calcolare
      if (video.duration === Infinity) {
        await waitFor(video, 'seeked', () => (video.currentTime = 1e9));
        if (generation !== this.generation) return;
      }
      const { videoWidth: width, videoHeight: height, duration } = video;
      if (!width || !height || !Number.isFinite(duration) || duration <= 0) throw new Error('video');
      if (width * height > MAX_FRAME_PIXELS) throw new Error('size');
      this.source.set({ width, height, duration, name: file.name });
      this.time.set('0:00');
    } catch (e) {
      if (generation !== this.generation) return;
      this.release();
      const code = e instanceof Error && e.message === 'size' ? 'size' : 'decode';
      this.error.set(this.i18n.t('vfe.err.' + code, { name: file.name }));
    }
    this.loading.set(false);
  }

  protected setNumber(key: NumberKey, raw: string): void {
    this[key].set(raw.trim() === '' ? NaN : Number(raw.replace(',', '.')));
    this.status.set('');
  }

  /** Copia nel campo l'istante su cui è fermo il lettore. */
  protected useCurrent(target: 'time' | 'start' | 'end'): void {
    const video = this.player()?.nativeElement;
    if (video) this[target].set(formatTime(video.currentTime, this.decimal()));
  }

  /** Sposta il lettore di un fotogramma (secondo i fotogrammi al secondo indicati). */
  protected nudge(direction: -1 | 1): void {
    const video = this.player()?.nativeElement;
    const s = this.source();
    if (!video || !s || !this.within(this.fps(), LIMITS.fps)) return;
    video.pause();
    video.currentTime = clampTime(video.currentTime + direction / this.fps(), s.duration);
    this.time.set(formatTime(video.currentTime, this.decimal()));
  }

  protected goTo(): void {
    const video = this.player()?.nativeElement;
    const t = this.singleTime();
    if (video && t !== null) {
      video.pause();
      video.currentTime = t;
    }
  }

  private async seek(video: HTMLVideoElement, time: number): Promise<void> {
    await waitFor(video, 'seeked', () => (video.currentTime = time));
  }

  private draw(video: HTMLVideoElement, width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(video, 0, 0, width, height);
    return canvas;
  }

  private async encode(canvas: HTMLCanvasElement, format: Format): Promise<Blob> {
    const quality = this.within(this.quality(), LIMITS.quality) ? this.quality() / 100 : 0.92;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, MIME[format], quality));
    if (!blob) throw new Error('encode');
    return blob;
  }

  private base(): string {
    return baseName(this.source()?.name ?? '', this.i18n.t('vfe.fallbackName'));
  }

  /** Esegue un lavoro sul video fuori pagina: uno alla volta, abbandonato se annullato o se cambia il file. */
  private async run(job: (video: HTMLVideoElement, stale: () => boolean) => Promise<string>): Promise<void> {
    const video = this.worker;
    if (!video || !this.source() || this.working()) return;
    const generation = this.generation;
    const stale = () => generation !== this.generation;
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    this.progress.set('');
    try {
      const message = await job(video, stale);
      if (!stale()) this.status.set(message);
    } catch {
      if (!stale()) this.error.set(this.i18n.t('vfe.err.export'));
    } finally {
      if (!stale()) {
        this.working.set(false);
        this.progress.set('');
      }
    }
  }

  protected cancel(): void {
    this.generation++;
    this.working.set(false);
    this.progress.set('');
    this.status.set(this.i18n.t('vfe.cancelled'));
  }

  protected extractOne(): void {
    const t = this.singleTime();
    if (t === null) return;
    void this.extract([t], false);
  }

  protected extractInterval(): void {
    const times = this.plan();
    if (Array.isArray(times)) void this.extract(times, true);
  }

  private async extract(times: number[], replace: boolean): Promise<void> {
    const s = this.source();
    if (!s || this.widthError()) return;
    const size = outputSize(s.width, s.height, this.width());
    const format = this.format();
    await this.run(async (video, stale) => {
      if (replace) this.shots.set([]);
      let bytes = this.shots().reduce((sum, shot) => sum + shot.blob.size, 0);
      for (let i = 0; i < times.length; i++) {
        this.progress.set(this.i18n.t('vfe.progress', { i: i + 1, n: times.length }));
        await this.seek(video, times[i]);
        if (stale()) return '';
        const canvas = this.draw(video, size.width, size.height);
        const blob = await this.encode(canvas, format);
        if (stale()) return '';
        bytes += blob.size;
        if (bytes > MAX_OUTPUT_BYTES || this.shots().length >= MAX_FRAMES) return this.i18n.t('vfe.limit', { n: this.shots().length });
        const small = outputSize(size.width, size.height, THUMB);
        const thumb = document.createElement('canvas');
        thumb.width = small.width;
        thumb.height = small.height;
        thumb.getContext('2d')?.drawImage(canvas, 0, 0, small.width, small.height);
        const shot: Shot = { id: this.nextId++, time: times[i], blob, thumb: thumb.toDataURL('image/jpeg', 0.8), name: frameName(this.base(), times[i], format), ...size };
        this.shots.update((list) => [...list, shot]);
      }
      return this.i18n.t('vfe.done.frames', { n: this.shots().length });
    });
  }

  protected download(id: number): void {
    const shot = this.shots().find((s) => s.id === id);
    if (shot) saveBytes(shot.blob, shot.name, shot.blob.type);
  }

  protected remove(id: number): void {
    this.shots.update((list) => list.filter((s) => s.id !== id));
    this.status.set('');
  }

  protected clear(): void {
    this.shots.set([]);
    this.status.set('');
  }

  protected async downloadZip(): Promise<void> {
    const shots = this.shots();
    if (shots.length === 0 || this.working()) return;
    const zipName = `${this.base()}-${this.i18n.t('vfe.zipSuffix')}.zip`;
    await this.run(async (_video, stale) => {
      const { zipSync } = await import('fflate');
      const files: Record<string, Uint8Array> = {};
      for (const shot of shots) {
        // due estrazioni nello stesso istante hanno lo stesso nome: si numerano
        let name = shot.name;
        for (let n = 2; files[name]; n++) name = shot.name.replace(/(\.\w+)$/, `-${n}$1`);
        files[name] = new Uint8Array(await shot.blob.arrayBuffer());
      }
      if (stale()) return '';
      saveBytes(zipSync(files, { level: 0 }), zipName, 'application/zip');
      return this.i18n.t('vfe.done.file', { name: zipName });
    });
  }

  protected async downloadSheet(): Promise<void> {
    const s = this.source();
    const sheet = this.sheet();
    if (!s || !sheet || typeof sheet === 'string') return;
    const format = this.format();
    const stamps = this.stamps();
    const times = sheetTimes(s.duration, sheet.cells.length);
    const name = `${this.base()}-${this.i18n.t('vfe.sheetSuffix')}.${format}`;
    await this.run(async (video, stale) => {
      const canvas = document.createElement('canvas');
      canvas.width = sheet.width;
      canvas.height = sheet.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      ctx.fillStyle = '#111111';
      ctx.fillRect(0, 0, sheet.width, sheet.height);
      const font = Math.max(11, Math.round(sheet.cellWidth / 22));
      ctx.font = `${font}px monospace`;
      ctx.textBaseline = 'middle';
      for (let i = 0; i < times.length; i++) {
        this.progress.set(this.i18n.t('vfe.progress', { i: i + 1, n: times.length }));
        await this.seek(video, times[i]);
        if (stale()) return '';
        const { x, y } = sheet.cells[i];
        ctx.drawImage(video, x, y, sheet.cellWidth, sheet.cellHeight);
        if (stamps) {
          const label = formatTime(times[i], this.decimal());
          const boxHeight = font + 6;
          ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
          ctx.fillRect(x, y + sheet.cellHeight - boxHeight, ctx.measureText(label).width + 8, boxHeight);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, x + 4, y + sheet.cellHeight - boxHeight / 2);
        }
      }
      const blob = await this.encode(canvas, format);
      if (stale()) return '';
      saveBytes(blob, name, MIME[format]);
      return this.i18n.t('vfe.done.file', { name });
    });
  }
}
