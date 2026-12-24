// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, computed, effect, inject, signal, viewChild } from '@angular/core';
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
  MAX_PIXELS, MAX_SIDE_COUNT, MAX_TILES, MAX_TILE_PX, MIME, ORDERS, OUT_FORMATS, PROFILE_ROWS, SPLIT_MODES,
  baseName, planSplit, sizeRange, tileName, tileNumber,
  type Order, type OutFormat, type SplitMode, type Tile,
} from './image-split';
import { ISP_DICTIONARIES } from './image-split.i18n';
import { SHARE_SCHEMA } from './image-split.share';

/** Lato lungo massimo dell'anteprima: le tessere si tagliano sempre dall'originale. */
const PREVIEW_MAX = 1200;

@Component({
  selector: 'app-image-split',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-split.page.html',
  styleUrl: './image-split.page.scss',
})
export class ImageSplitPage implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly maxCount = MAX_SIDE_COUNT;
  protected readonly maxTilePx = MAX_TILE_PX;
  protected readonly profileRows = PROFILE_ROWS;

  protected readonly mode = signal<SplitMode>('grid');
  protected readonly cols = signal(3);
  protected readonly rows = signal(3);
  protected readonly tileW = signal(1080);
  protected readonly tileH = signal(1080);
  protected readonly order = signal<Order>('reading');
  protected readonly format = signal<OutFormat>('png');
  protected readonly quality = signal(92);

  protected readonly source = signal<{ width: number; height: number; name: string } | null>(null);
  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  private bitmap: ImageBitmap | null = null;
  /** Cambia a ogni caricamento (e alla chiusura): il lavoro avviato prima si abbandona. */
  private generation = 0;

  protected readonly modes = computed<SegmentOption<SplitMode>[]>(() => SPLIT_MODES.map((m) => ({ value: m, label: this.i18n.t('isp.mode.' + m) })));
  protected readonly orders = computed<SegmentOption<Order>[]>(() => ORDERS.map((o) => ({ value: o, label: this.i18n.t('isp.order.' + o) })));
  protected readonly formats: SegmentOption<OutFormat>[] = OUT_FORMATS.map((f) => ({ value: f, label: f === 'png' ? 'PNG' : 'JPEG' }));

  protected readonly plan = computed(() => {
    const s = this.source();
    return s ? planSplit(s.width, s.height, { mode: this.mode(), cols: this.cols(), rows: this.rows(), tileW: this.tileW(), tileH: this.tileH() }) : null;
  });
  protected readonly planError = computed(() => {
    const p = this.plan();
    return p && !p.ok ? this.i18n.t('isp.err.' + p.error, { max: p.error === 'count' ? MAX_SIDE_COUNT : p.error === 'size' ? MAX_TILE_PX : MAX_TILES }) : '';
  });
  private readonly tiles = computed(() => {
    const p = this.plan();
    return p?.ok ? p.tiles : [];
  });
  protected readonly summary = computed(() => {
    const p = this.plan();
    if (!p?.ok) return '';
    return this.i18n.t('isp.summary', {
      n: p.tiles.length,
      cols: p.cols,
      rows: p.rows,
      w: sizeRange(p.tiles.map((t) => t.w)),
      h: sizeRange(p.tiles.map((t) => t.h)),
    });
  });
  protected readonly cells = computed(() => {
    const s = this.source();
    const tiles = this.tiles();
    if (!s) return [];
    return tiles.map((t, i) => {
      const n = tileNumber(i, tiles.length, this.order());
      return {
        index: i,
        n,
        style: { left: `${(t.x / s.width) * 100}%`, top: `${(t.y / s.height) * 100}%`, width: `${(t.w / s.width) * 100}%`, height: `${(t.h / s.height) * 100}%` },
        label: this.i18n.t('isp.tile', { n, row: t.row + 1, col: t.col + 1, w: t.w, h: t.h }),
      };
    });
  });
  protected readonly stageStyle = computed(() => {
    const s = this.source();
    return s ? { 'aspect-ratio': `${s.width} / ${s.height}`, width: `min(100%, calc(60vh * ${s.width / s.height}))` } : {};
  });

  // ---- link condivisibile: solo impostazioni ----
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    cols: this.cols(),
    rows: this.rows(),
    tileW: this.tileW(),
    tileH: this.tileH(),
    order: this.order(),
    format: this.format(),
    quality: this.quality(),
  });
  /** I dati arrivano già validati dallo schema. */
  protected restoreShared(d: ShareData): void {
    if (d['mode'] !== undefined) this.mode.set(d['mode'] as SplitMode);
    if (d['cols'] !== undefined) this.cols.set(d['cols'] as number);
    if (d['rows'] !== undefined) this.rows.set(d['rows'] as number);
    if (d['tileW'] !== undefined) this.tileW.set(d['tileW'] as number);
    if (d['tileH'] !== undefined) this.tileH.set(d['tileH'] as number);
    if (d['order'] !== undefined) this.order.set(d['order'] as Order);
    if (d['format'] !== undefined) this.format.set(d['format'] as OutFormat);
    if (d['quality'] !== undefined) this.quality.set(d['quality'] as number);
  }

  constructor() {
    this.i18n.register(ISP_DICTIONARIES);
    // il canvas compare solo dopo il caricamento: si disegna quando c'è
    effect(() => {
      const canvas = this.canvasRef()?.nativeElement;
      const s = this.source();
      const bmp = this.bitmap;
      if (!this.browser || !canvas || !s || !bmp) return;
      const scale = Math.min(1, PREVIEW_MAX / Math.max(s.width, s.height));
      canvas.width = Math.max(1, Math.round(s.width * scale));
      canvas.height = Math.max(1, Math.round(s.height * scale));
      canvas.getContext('2d')?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    });
  }

  ngOnDestroy(): void {
    this.generation++;
    this.bitmap?.close();
    this.bitmap = null;
  }

  protected async onFile(file: File): Promise<void> {
    const generation = ++this.generation;
    this.error.set('');
    this.status.set('');
    this.working.set(false);
    this.loading.set(true);
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (generation !== this.generation) {
        bmp.close();
        return;
      }
      if (bmp.width * bmp.height > MAX_PIXELS) {
        const mp = formatNumber(Math.ceil((bmp.width * bmp.height) / 100_000) / 10, this.i18n.lang(), 1);
        bmp.close();
        this.error.set(this.i18n.t('isp.err.tooBig', { mp, max: MAX_PIXELS / 1_000_000 }));
      } else {
        this.bitmap?.close();
        this.bitmap = bmp;
        this.source.set({ width: bmp.width, height: bmp.height, name: file.name });
      }
    } catch {
      if (generation === this.generation) this.error.set(this.i18n.t('isp.err.decode', { name: file.name }));
    }
    if (generation === this.generation) this.loading.set(false);
  }

  /** Campo numerico: un valore vuoto o non intero resta nello stato e viene segnalato dal piano. */
  protected setNumber(key: 'cols' | 'rows' | 'tileW' | 'tileH', raw: string): void {
    this[key].set(raw.trim() === '' ? 0 : Number(raw));
    this.status.set('');
  }

  protected profile(rows: number): void {
    this.mode.set('grid');
    this.cols.set(3);
    this.rows.set(rows);
    this.order.set('posting');
    this.status.set('');
  }

  private nameOf(tile: Tile, index: number, count: number): string {
    return tileName(baseName(this.source()?.name ?? '', this.i18n.t('isp.fallbackName')), tile, index, count, this.order(), this.format());
  }

  private async encode(canvas: HTMLCanvasElement, bmp: ImageBitmap, t: Tile, format: OutFormat): Promise<Blob> {
    canvas.width = t.w;
    canvas.height = t.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    if (format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, t.w, t.h);
    }
    ctx.drawImage(bmp, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, MIME[format], this.quality() / 100));
    if (!blob) throw new Error('encode');
    return blob;
  }

  protected async downloadOne(index: number): Promise<void> {
    const bmp = this.bitmap;
    const tiles = this.tiles();
    const tile = tiles[index];
    if (!bmp || !tile || this.working()) return;
    const generation = this.generation;
    const format = this.format();
    const name = this.nameOf(tile, index, tiles.length);
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    const canvas = document.createElement('canvas');
    try {
      const blob = await this.encode(canvas, bmp, tile, format);
      if (generation !== this.generation) return;
      saveBytes(blob, name, MIME[format]);
      this.status.set(this.i18n.t('isp.done.one', { name }));
    } catch {
      if (generation === this.generation) this.error.set(this.i18n.t('isp.err.export'));
    } finally {
      canvas.width = 0;
      if (generation === this.generation) this.working.set(false);
    }
  }

  protected async downloadZip(): Promise<void> {
    const bmp = this.bitmap;
    const tiles = this.tiles();
    if (!bmp || tiles.length === 0 || this.working()) return;
    const generation = this.generation;
    const format = this.format();
    // nomi fissati subito: le impostazioni possono cambiare mentre si lavora
    const names = tiles.map((t, i) => this.nameOf(t, i, tiles.length));
    const zipName = `${baseName(this.source()?.name ?? '', this.i18n.t('isp.fallbackName'))}-${this.i18n.t('isp.zipSuffix')}.zip`;
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    const canvas = document.createElement('canvas');
    try {
      const { zipSync } = await import('fflate');
      const files: Record<string, Uint8Array> = {};
      for (let i = 0; i < tiles.length; i++) {
        // il controllo precede il disegno: un'immagine sostituita ha il bitmap già chiuso
        if (generation !== this.generation) return;
        const blob = await this.encode(canvas, bmp, tiles[i], format);
        files[names[i]] = new Uint8Array(await blob.arrayBuffer());
      }
      if (generation !== this.generation) return;
      // PNG e JPEG sono già compressi: nello ZIP si salvano così come sono
      saveBytes(zipSync(files, { level: 0 }), zipName, 'application/zip');
      this.status.set(this.i18n.t('isp.done.zip', { name: zipName, n: tiles.length }));
    } catch {
      if (generation === this.generation) this.error.set(this.i18n.t('isp.err.export'));
    } finally {
      canvas.width = 0;
      if (generation === this.generation) this.working.set(false);
    }
  }
}
