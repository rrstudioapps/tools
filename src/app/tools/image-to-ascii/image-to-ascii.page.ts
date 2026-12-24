// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  MAX_COLS, MAX_CUSTOM, MAX_PIXELS, MAX_ROWS, MIN_COLS, SET_IDS, cellColor, clampCols, gridSize, outputName, pageColors, rampOf, sampleCells,
  toAscii, toHtml, toText, type AsciiArt, type SetId,
} from './image-to-ascii';
import { I2A_DICTIONARIES } from './image-to-ascii.i18n';
import { SHARE_SCHEMA } from './image-to-ascii.share';

/** Cella del PNG e dell'anteprima a colori: 7×14 px, proporzione 1:2. */
const CELL_W = 7;
const CELL_H = 14;
/** Pixel letti per ogni carattere in orizzontale. */
const SAMPLES = 6;
const MONO = 'ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace';

function drawArt(canvas: HTMLCanvasElement, art: AsciiArt, color: boolean, invert: boolean): boolean {
  canvas.width = art.cols * CELL_W;
  canvas.height = art.rows * CELL_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const { bg, fg } = pageColors(invert);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.font = `12px ${MONO}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = fg;
  art.chars.forEach((row, r) => {
    row.forEach((ch, c) => {
      if (ch === ' ') return;
      if (color) ctx.fillStyle = cellColor(art, r, c);
      ctx.fillText(ch, (c + 0.5) * CELL_W, (r + 0.5) * CELL_H);
    });
  });
  return true;
}

@Component({
  selector: 'app-image-to-ascii',
  imports: [CopyButton, FileDrop, Icon, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-to-ascii.page.html',
  styleUrl: './image-to-ascii.page.scss',
})
export class ImageToAsciiPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly sets = SET_IDS;
  protected readonly minCols = MIN_COLS;
  protected readonly maxCols = MAX_COLS;
  protected readonly maxCustom = MAX_CUSTOM * 2;

  protected readonly cols = signal(100);
  protected readonly set = signal<SetId>('standard');
  protected readonly custom = signal(' .oO@');
  protected readonly color = signal(false);
  protected readonly invert = signal(false);
  protected readonly brightness = signal(0);
  protected readonly contrast = signal(0);

  protected readonly loading = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly fileName = signal('');
  private readonly bitmap = signal<ImageBitmap | null>(null);
  private loadId = 0;

  protected readonly source = computed(() => {
    const b = this.bitmap();
    return b ? { width: b.width, height: b.height } : null;
  });
  protected readonly ramp = computed(() => rampOf(this.set(), this.custom()));

  /** Pixel dell'immagine ridotta: si rileggono solo se cambiano immagine o colonne. */
  private readonly pixels = computed(() => {
    const bmp = this.bitmap();
    if (!this.browser || !bmp) return null;
    const grid = gridSize(bmp.width, bmp.height, this.cols());
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.min(bmp.width, grid.cols * SAMPLES));
    canvas.height = Math.max(1, Math.min(MAX_ROWS * SAMPLES, Math.round((bmp.height * canvas.width) / bmp.width)));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return { grid, data: ctx.getImageData(0, 0, canvas.width, canvas.height) };
  });
  protected readonly art = computed(() => {
    const p = this.pixels();
    const ramp = this.ramp();
    if (!p || !ramp) return null;
    const { cols, rows } = p.grid;
    const invert = this.invert();
    const cells = sampleCells(p.data.data, p.data.width, p.data.height, cols, rows, invert ? 17 : 255);
    return toAscii(cells, cols, rows, ramp, { invert, brightness: this.brightness(), contrast: this.contrast() });
  });
  protected readonly text = computed(() => {
    const a = this.art();
    return a ? toText(a) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    cols: this.cols(),
    set: this.set(),
    custom: this.custom(),
    color: this.color(),
    invert: this.invert(),
    brightness: this.brightness(),
    contrast: this.contrast(),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (typeof s['cols'] === 'number') this.cols.set(clampCols(s['cols']));
    if (SET_IDS.includes(s['set'] as SetId)) this.set.set(s['set'] as SetId);
    if (typeof s['custom'] === 'string') this.custom.set(s['custom']);
    if (typeof s['color'] === 'boolean') this.color.set(s['color']);
    if (typeof s['invert'] === 'boolean') this.invert.set(s['invert']);
    if (typeof s['brightness'] === 'number') this.brightness.set(s['brightness']);
    if (typeof s['contrast'] === 'number') this.contrast.set(s['contrast']);
  }

  constructor() {
    this.i18n.register(I2A_DICTIONARIES);
    // anteprima a colori su canvas: migliaia di <span> rallenterebbero la pagina
    effect(() => {
      const art = this.art();
      const invert = this.invert();
      const canvas = this.canvasRef()?.nativeElement;
      if (this.browser && art && canvas) drawArt(canvas, art, true, invert);
    });
    inject(DestroyRef).onDestroy(() => {
      this.loadId++;
      this.bitmap()?.close();
    });
  }

  protected async onFiles(list: File[]): Promise<void> {
    const file = list.find((f) => /^image\/(jpeg|png|webp|gif|bmp)$/.test(f.type) || /\.(jpe?g|png|webp|gif|bmp)$/i.test(f.name));
    if (!file) {
      this.error.set(this.i18n.t('i2a.err.notImage'));
      return;
    }
    const id = ++this.loadId;
    this.error.set('');
    this.status.set('');
    this.loading.set(true);
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (id !== this.loadId) {
        bmp.close();
        return;
      }
      if (bmp.width * bmp.height > MAX_PIXELS) {
        bmp.close();
        this.error.set(this.i18n.t('i2a.err.tooBig', { max: MAX_PIXELS / 1_000_000 }));
        return;
      }
      const old = this.bitmap();
      this.fileName.set(file.name);
      this.bitmap.set(bmp);
      old?.close();
    } catch {
      if (id === this.loadId) this.error.set(this.i18n.t('i2a.err.decode', { name: file.name }));
    } finally {
      if (id === this.loadId) this.loading.set(false);
    }
  }

  protected setCols(raw: string, input?: HTMLInputElement): void {
    if (raw.trim() !== '') this.cols.set(clampCols(Number(raw)));
    if (input) input.value = String(this.cols());
  }

  protected clear(): void {
    this.loadId++;
    const old = this.bitmap();
    this.bitmap.set(null);
    old?.close();
    this.fileName.set('');
    this.loading.set(false);
    this.error.set('');
    this.status.set('');
  }

  private saved(name: string): void {
    this.status.set(this.i18n.t('i2a.done', { name }));
  }

  protected downloadText(): void {
    if (!this.art()) return;
    const name = outputName(this.fileName(), 'txt');
    saveBytes(new TextEncoder().encode(this.text() + '\n'), name, 'text/plain;charset=utf-8');
    this.saved(name);
  }

  protected downloadHtml(): void {
    const art = this.art();
    if (!art) return;
    const name = outputName(this.fileName(), 'html');
    saveBytes(new TextEncoder().encode(toHtml(art, { color: this.color(), invert: this.invert(), lang: this.i18n.lang() })), name, 'text/html;charset=utf-8');
    this.saved(name);
  }

  protected async downloadPng(): Promise<void> {
    const art = this.art();
    if (!art) return;
    this.error.set('');
    const canvas = document.createElement('canvas');
    const ok = drawArt(canvas, art, this.color(), this.invert());
    const blob = ok ? await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png')) : null;
    canvas.width = 0;
    if (!blob) {
      this.error.set(this.i18n.t('i2a.err.export'));
      return;
    }
    const name = outputName(this.fileName(), 'png');
    saveBytes(blob, name, 'image/png');
    this.saved(name);
  }
}
