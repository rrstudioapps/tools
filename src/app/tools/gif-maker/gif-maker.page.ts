// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { moveItem, placePhoto } from '../photo-collage/photo-collage';
import {
  DEFAULTS, GIF_TRAILER, LIMITS, MAX_FRAMES, MAX_TOTAL_PIXELS,
  checkSettings, gifFrame, gifHeader, isHexColor, quantize, suggestSize, toCentiseconds,
  type FitMode, type GifSettings,
} from './gif-maker';
import { GIF_MAKER_DICTIONARIES } from './gif-maker.i18n';
import { SHARE_SCHEMA } from './gif-maker.share';

const ACCEPT = 'image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,.jpg,.jpeg,.png,.webp,.avif,.gif,.bmp';
const MAX_FILE_BYTES = 30 * 1024 * 1024;

interface Frame {
  id: number;
  name: string;
  file: File;
  /** Object URL della miniatura. */
  url: string;
  width: number;
  height: number;
  /** Durata propria in millisecondi; null = quella generale. */
  delay: number | null;
}

interface Result {
  blob: Blob;
  url: string;
}

type NumberField = 'delayMs' | 'plays' | 'width' | 'height' | 'colors';

@Component({
  selector: 'app-gif-maker',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gif-maker.page.html',
  styleUrl: './gif-maker.page.scss',
})
export class GifMakerPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly accept = ACCEPT;
  protected readonly limits = LIMITS;
  protected readonly maxFrames = MAX_FRAMES;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly frames = signal<Frame[]>([]);
  protected readonly settings = signal<GifSettings>({ ...DEFAULTS });
  protected readonly loading = signal(false);
  /** Fotogramma in lavorazione (da 1), 0 quando non si sta creando. */
  protected readonly progress = signal(0);
  protected readonly result = signal<Result | null>(null);
  protected readonly error = signal('');
  protected readonly announce = signal('');

  protected readonly count = computed(() => this.frames().length);
  protected readonly invalid = computed(() => checkSettings(this.settings(), this.frames().map((f) => f.delay)));
  protected readonly invalidText = computed(() => {
    const e = this.invalid();
    return e ? this.i18n.t('gfm.err.' + e, { max: Math.floor(MAX_TOTAL_PIXELS / 1_000_000) }) : '';
  });
  protected readonly duration = computed(() => {
    const s = this.settings();
    const total = this.frames().reduce((t, f) => t + toCentiseconds(f.delay ?? s.delayMs), 0) / 100;
    return Number.isFinite(total) ? new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 2 }).format(total) : '';
  });
  protected readonly fits = computed<SegmentOption<FitMode>[]>(() => [
    { value: 'contain', label: this.i18n.t('gfm.fit.contain') },
    { value: 'fill', label: this.i18n.t('gfm.fit.fill') },
  ]);
  protected readonly resultSize = computed(() => {
    const r = this.result();
    return r ? formatBytes(r.blob.size, this.i18n.locale()) : '';
  });

  protected readonly shareState = (): ShareData => {
    const s = this.settings();
    const n = (v: number, r: { min: number; max: number }, d: number) => (Number.isInteger(v) && v >= r.min && v <= r.max ? v : d);
    return {
      delay: n(s.delayMs, LIMITS.delayMs, DEFAULTS.delayMs),
      plays: n(s.plays, LIMITS.plays, DEFAULTS.plays),
      width: n(s.width, LIMITS.side, DEFAULTS.width),
      height: n(s.height, LIMITS.side, DEFAULTS.height),
      fit: s.fit,
      bg: s.background,
      dither: s.dither,
      colors: n(s.colors, LIMITS.colors, DEFAULTS.colors),
    };
  };

  private nextId = 1;
  /** Con true le misure sono state scelte a mano (o dal link) e la prima immagine non le cambia. */
  private sizeChosen = false;
  /** Cambia a ogni modifica: una creazione in corso con un numero vecchio si ferma. */
  private generation = 0;
  private destroyed = false;

  constructor() {
    this.i18n.register(GIF_MAKER_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.invalidate();
      for (const f of this.frames()) URL.revokeObjectURL(f.url);
    });
  }

  /** Il risultato mostrato non corrisponde più: si butta e si ferma la creazione in corso. */
  private invalidate(): void {
    this.generation++;
    this.progress.set(0);
    const r = this.result();
    if (r) URL.revokeObjectURL(r.url);
    this.result.set(null);
  }

  // ---- immagini ----
  protected async onFiles(files: File[]): Promise<void> {
    if (!this.browser || this.loading() || files.length === 0) return;
    this.error.set('');
    this.loading.set(true);
    const errors: string[] = [];
    const free = MAX_FRAMES - this.count();
    if (files.length > free) errors.push(this.i18n.t('gfm.err.max', { max: MAX_FRAMES }));
    const added: Frame[] = [];
    for (const file of files.slice(0, Math.max(0, free))) {
      if (file.size > MAX_FILE_BYTES) {
        errors.push(this.i18n.t('gfm.err.big', { name: file.name }));
        continue;
      }
      try {
        const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
        const { width, height } = bitmap;
        bitmap.close();
        if (this.destroyed) break;
        added.push({ id: this.nextId++, name: file.name, file, url: URL.createObjectURL(file), width, height, delay: null });
      } catch {
        errors.push(this.i18n.t('gfm.err.decode', { name: file.name }));
      }
    }
    if (this.destroyed) {
      for (const f of added) URL.revokeObjectURL(f.url);
      return;
    }
    this.loading.set(false);
    if (added.length > 0) {
      this.invalidate();
      if (this.count() === 0 && !this.sizeChosen) this.settings.update((s) => ({ ...s, ...suggestSize(added[0].width, added[0].height) }));
      this.frames.update((l) => [...l, ...added]);
      this.announce.set(this.i18n.t('gfm.added', { n: added.length }));
    }
    this.error.set(errors.join(' '));
  }

  protected remove(f: Frame): void {
    this.invalidate();
    URL.revokeObjectURL(f.url);
    this.frames.update((l) => l.filter((x) => x.id !== f.id));
    this.announce.set(this.i18n.t('gfm.removed', { name: f.name }));
  }

  protected move(index: number, delta: number): void {
    const list = this.frames();
    const to = Math.min(list.length - 1, Math.max(0, index + delta));
    if (to === index) return;
    this.invalidate();
    this.frames.set(moveItem(list, index, delta));
    this.announce.set(this.i18n.t('gfm.moved', { name: list[index].name, pos: to + 1, total: list.length }));
  }

  protected reverse(): void {
    this.invalidate();
    this.frames.update((l) => [...l].reverse());
    this.announce.set(this.i18n.t('gfm.reversed'));
  }

  protected clear(): void {
    this.invalidate();
    for (const f of this.frames()) URL.revokeObjectURL(f.url);
    this.frames.set([]);
    this.error.set('');
    this.announce.set('');
  }

  // ---- impostazioni ----
  protected patch(p: Partial<GifSettings>): void {
    this.invalidate();
    if (p.width !== undefined || p.height !== undefined) this.sizeChosen = true;
    this.settings.update((s) => ({ ...s, ...p }));
  }

  protected setNumber(key: NumberField, raw: string): void {
    this.patch({ [key]: raw.trim() === '' ? NaN : Number(raw) });
  }

  protected setDelay(frame: Frame, raw: string): void {
    this.invalidate();
    const delay = raw.trim() === '' ? null : Number(raw);
    this.frames.update((l) => l.map((f) => (f.id === frame.id ? { ...f, delay } : f)));
  }

  protected badDelay(v: number | null): boolean {
    return v !== null && !(Number.isInteger(v) && v >= LIMITS.delayMs.min && v <= LIMITS.delayMs.max);
  }

  protected setBackground(v: string): void {
    if (isHexColor(v)) this.patch({ background: v });
  }

  protected shown(v: number): number | '' {
    return Number.isFinite(v) ? v : '';
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const next: Record<string, unknown> = {};
    for (const k of ['plays', 'width', 'height', 'fit', 'dither', 'colors']) if (s[k] !== undefined) next[k] = s[k];
    if (s['delay'] !== undefined) next['delayMs'] = s['delay'];
    if (s['bg'] !== undefined) next['background'] = s['bg'];
    this.patch(next as Partial<GifSettings>);
  }

  // ---- creazione ----
  protected async create(): Promise<void> {
    const frames = this.frames();
    const s = this.settings();
    if (frames.length === 0 || this.invalid() || this.progress() > 0) return;
    this.invalidate();
    this.error.set('');
    const gen = this.generation;
    const canvas = document.createElement('canvas');
    canvas.width = s.width;
    canvas.height = s.height;
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas');
      ctx.imageSmoothingQuality = 'high';
      const parts: Uint8Array[] = [gifHeader(s.width, s.height, s.plays)];
      for (let i = 0; i < frames.length; i++) {
        this.progress.set(i + 1);
        // un fotogramma per volta, lasciando respirare il browser fra l'uno e l'altro
        await new Promise((res) => setTimeout(res, 0));
        const bitmap = await createImageBitmap(frames[i].file, { imageOrientation: 'from-image' });
        try {
          if (gen !== this.generation) return;
          const p = placePhoto(bitmap.width, bitmap.height, { x: 0, y: 0, w: s.width, h: s.height }, s.fit);
          ctx.fillStyle = s.background;
          ctx.fillRect(0, 0, s.width, s.height);
          ctx.drawImage(bitmap, p.sx, p.sy, p.sw, p.sh, p.dx, p.dy, p.dw, p.dh);
        } finally {
          bitmap.close();
        }
        const pixels = ctx.getImageData(0, 0, s.width, s.height).data;
        parts.push(gifFrame(quantize(pixels, s.width, s.height, s.colors, s.dither), s.width, s.height, toCentiseconds(frames[i].delay ?? s.delayMs)));
      }
      parts.push(GIF_TRAILER);
      const blob = new Blob(parts as BlobPart[], { type: 'image/gif' });
      this.result.set({ blob, url: URL.createObjectURL(blob) });
      this.progress.set(0);
    } catch {
      if (gen !== this.generation) return;
      this.progress.set(0);
      this.error.set(this.i18n.t('gfm.err.create'));
    } finally {
      canvas.width = canvas.height = 0;
    }
  }

  protected cancel(): void {
    this.invalidate();
  }

  protected download(): void {
    const r = this.result();
    if (r) saveBytes(r.blob, this.i18n.lang() === 'it' ? 'animazione.gif' : 'animation.gif', 'image/gif');
  }
}
