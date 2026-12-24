// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, PLATFORM_ID, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatNumber } from '../../shared/decimal';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { ALIGNS, MAX_PIXELS, VIEWS, compare, layout, paintDiff, percent, shrinkMask, type Align, type Diff, type Layout, type Placement, type View } from './image-compare';
import { IMC_DICTIONARIES } from './image-compare.i18n';
import { SHARE_SCHEMA } from './image-compare.share';

type Side = 'a' | 'b';
interface Loaded {
  name: string;
  width: number;
  height: number;
  bitmap: ImageBitmap;
}
/** Pixel delle due immagini disposte sulla tela comune. */
interface Pixels {
  layout: Layout;
  a: ImageData;
  b: ImageData;
}

/** Lato lungo massimo dell'anteprima: il confronto usa sempre la risoluzione piena. */
const PREVIEW_MAX = 1400;

@Component({
  selector: 'app-image-compare',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-compare.page.html',
  styleUrl: './image-compare.page.scss',
})
export class ImageComparePage implements OnDestroy {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasA = viewChild<ElementRef<HTMLCanvasElement>>('canvasA');
  private readonly canvasB = viewChild<ElementRef<HTMLCanvasElement>>('canvasB');
  private readonly canvasDiff = viewChild<ElementRef<HTMLCanvasElement>>('canvasDiff');

  protected readonly sides: readonly Side[] = ['a', 'b'];
  protected readonly view = signal<View>('slider');
  protected readonly align = signal<Align>('corner');
  protected readonly threshold = signal(10);
  protected readonly position = signal(50);
  protected readonly opacity = signal(50);

  protected readonly images = signal<Record<Side, Loaded | null>>({ a: null, b: null });
  protected readonly errors = signal<Record<Side, string>>({ a: '', b: '' });
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly working = signal(false);
  private readonly pixels = signal<Pixels | null>(null);
  protected readonly diff = signal<Diff | null>(null);
  private readonly loadSeq: Record<Side, number> = { a: 0, b: 0 };
  private dragging = false;
  private destroyed = false;

  protected readonly views = computed<SegmentOption<View>[]>(() => VIEWS.map((v) => ({ value: v, label: this.i18n.t('imc.view.' + v) })));
  protected readonly aligns = computed<SegmentOption<Align>[]>(() => ALIGNS.map((v) => ({ value: v, label: this.i18n.t('imc.align.' + v) })));

  protected readonly sizesDiffer = computed(() => {
    const { a, b } = this.images();
    return !!a && !!b && (a.width !== b.width || a.height !== b.height);
  });
  protected readonly ready = computed(() => this.pixels() !== null);
  protected readonly stageStyle = computed(() => {
    const p = this.pixels();
    if (!p) return {};
    const { width, height } = p.layout;
    return { 'aspect-ratio': `${width} / ${height}`, width: `min(100%, calc(62vh * ${width / height}))` };
  });
  protected readonly resultText = computed(() => {
    const d = this.diff();
    if (!d) return '';
    if (d.different === 0) return this.i18n.t('imc.same');
    const lang = this.i18n.lang();
    return this.i18n.t('imc.result', { pct: formatNumber(percent(d.different, d.total), lang, 2), n: d.different, total: d.total });
  });
  protected readonly boxText = computed(() => {
    const box = this.diff()?.box;
    return box ? this.i18n.t('imc.box', { x: box.x, y: box.y, w: box.w, h: box.h }) : '';
  });

  // ---- link condivisibile: solo impostazioni ----
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    view: this.view(),
    align: this.align(),
    threshold: this.threshold(),
    position: this.position(),
    opacity: this.opacity(),
  });
  /** I dati arrivano già validati dallo schema. */
  protected restoreShared(d: ShareData): void {
    if (d['view'] !== undefined) this.view.set(d['view'] as View);
    if (d['align'] !== undefined) this.align.set(d['align'] as Align);
    if (d['threshold'] !== undefined) this.threshold.set(d['threshold'] as number);
    if (d['position'] !== undefined) this.position.set(d['position'] as number);
    if (d['opacity'] !== undefined) this.opacity.set(d['opacity'] as number);
  }

  constructor() {
    this.i18n.register(IMC_DICTIONARIES);
    // disposizione dei pixel: solo quando cambiano le immagini o l'allineamento
    effect(() => {
      const { a, b } = this.images();
      const align = this.align();
      if (!this.browser) return;
      untracked(() => this.arrange(a, b, align));
    });
    // differenza: anche a ogni cambio di soglia
    effect(() => {
      const p = this.pixels();
      const threshold = this.threshold();
      untracked(() => {
        this.diff.set(p ? compare(p.a.data, p.b.data, p.layout, threshold) : null);
        this.status.set('');
      });
    });
    // anteprime: i canvas compaiono solo quando c'è il confronto; in un solo effetto, così A è dipinta prima delle differenze
    effect(() => {
      const p = this.pixels();
      const d = this.diff();
      const a = this.canvasA()?.nativeElement;
      const b = this.canvasB()?.nativeElement;
      const out = this.canvasDiff()?.nativeElement;
      if (!p || !d || !a || !b || !out) return;
      untracked(() => {
        this.paintLayers(p, a, b);
        this.paintPreviewDiff(p, d, a, out);
      });
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.images().a?.bitmap.close();
    this.images().b?.bitmap.close();
  }

  protected async onFile(side: Side, file: File): Promise<void> {
    const seq = ++this.loadSeq[side];
    this.setError(side, '');
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (this.destroyed || seq !== this.loadSeq[side]) {
        bitmap.close();
        return;
      }
      const { width, height } = bitmap;
      if (width * height > MAX_PIXELS) {
        bitmap.close();
        this.setError(side, this.i18n.t('imc.err.tooBig', { mp: formatNumber(Math.ceil((width * height) / 100_000) / 10, this.i18n.lang(), 1), max: MAX_PIXELS / 1_000_000 }));
        return;
      }
      this.images()[side]?.bitmap.close();
      this.images.update((images) => ({ ...images, [side]: { name: file.name, width, height, bitmap } }));
    } catch {
      if (seq === this.loadSeq[side]) this.setError(side, this.i18n.t('imc.err.decode', { name: file.name }));
    }
  }

  private setError(side: Side, message: string): void {
    this.errors.update((e) => ({ ...e, [side]: message }));
  }

  protected swap(): void {
    // i caricamenti in corso finirebbero sul lato sbagliato: si scartano
    this.loadSeq.a++;
    this.loadSeq.b++;
    this.images.update(({ a, b }) => ({ a: b, b: a }));
    this.errors.update(({ a, b }) => ({ a: b, b: a }));
  }

  private arrange(a: Loaded | null, b: Loaded | null, align: Align): void {
    this.error.set('');
    this.pixels.set(null);
    if (!a || !b) return;
    const l = layout(a, b, align);
    if (l.width * l.height > MAX_PIXELS) {
      this.error.set(this.i18n.t('imc.err.canvas', { w: l.width, h: l.height }));
      return;
    }
    const canvas = document.createElement('canvas');
    try {
      const draw = (bitmap: ImageBitmap, p: Placement): ImageData => {
        // cambiare la larghezza svuota il canvas
        canvas.width = l.width;
        canvas.height = l.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('canvas');
        ctx.drawImage(bitmap, p.x, p.y, p.w, p.h);
        return ctx.getImageData(0, 0, l.width, l.height);
      };
      this.pixels.set({ layout: l, a: draw(a.bitmap, l.a), b: draw(b.bitmap, l.b) });
    } catch {
      this.error.set(this.i18n.t('imc.err.memory'));
    } finally {
      canvas.width = 0;
    }
  }

  private previewSize(l: Layout): { width: number; height: number } {
    const scale = Math.min(1, PREVIEW_MAX / Math.max(l.width, l.height));
    return { width: Math.max(1, Math.round(l.width * scale)), height: Math.max(1, Math.round(l.height * scale)) };
  }

  private paintLayers(p: Pixels, a: HTMLCanvasElement, b: HTMLCanvasElement): void {
    const size = this.previewSize(p.layout);
    const full = document.createElement('canvas');
    full.width = p.layout.width;
    full.height = p.layout.height;
    for (const [target, data] of [[a, p.a], [b, p.b]] as const) {
      full.getContext('2d')?.putImageData(data, 0, 0);
      target.width = size.width;
      target.height = size.height;
      target.getContext('2d')?.drawImage(full, 0, 0, size.width, size.height);
    }
    full.width = 0;
  }

  private paintPreviewDiff(p: Pixels, d: Diff, a: HTMLCanvasElement, canvas: HTMLCanvasElement): void {
    const size = this.previewSize(p.layout);
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(a, 0, 0);
    const data = ctx.getImageData(0, 0, size.width, size.height);
    paintDiff(data.data, shrinkMask(d.mask, p.layout, size));
    ctx.putImageData(data, 0, 0);
  }

  // ---- cursore prima/dopo trascinabile (da tastiera si usa il campo a scorrimento) ----
  protected onPointerDown(e: PointerEvent): void {
    if (this.view() !== 'slider' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.dragging = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    this.onPointerMove(e);
  }
  protected onPointerMove(e: PointerEvent): void {
    if (!this.dragging) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (box.width > 0) this.position.set(Math.round(Math.min(100, Math.max(0, ((e.clientX - box.left) / box.width) * 100))));
  }
  protected onPointerUp(): void {
    this.dragging = false;
  }

  protected async download(): Promise<void> {
    const p = this.pixels();
    const d = this.diff();
    if (!p || !d || this.working()) return;
    this.working.set(true);
    this.status.set('');
    this.error.set('');
    const canvas = document.createElement('canvas');
    try {
      canvas.width = p.layout.width;
      canvas.height = p.layout.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      const copy = new ImageData(new Uint8ClampedArray(p.a.data), p.layout.width, p.layout.height);
      paintDiff(copy.data, d.mask);
      ctx.putImageData(copy, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('encode');
      if (this.destroyed) return;
      const name = this.i18n.t('imc.fileName');
      saveBytes(blob, name, 'image/png');
      this.status.set(this.i18n.t('imc.done', { name }));
    } catch {
      this.error.set(this.i18n.t('imc.err.memory'));
    } finally {
      canvas.width = 0;
      this.working.set(false);
    }
  }
}
