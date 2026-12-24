// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  ALIGNS, DEFAULT_STYLE, FONTS, LIMITS, MAX_LAYERS, MAX_PIXELS, MAX_TEXT, MIME, OUT_FORMATS,
  arrowStep, boxToPercent, clampNumber, clampUnit, drawLayer, isHexColor, layoutLayer, memeLayers, moveBy, newLayer, outputName, pickStyle,
  type Align, type FontId, type Layer, type NumericKey, type OutFormat, type TextStyle,
} from './image-add-text';
import { IAT_DICTIONARIES } from './image-add-text.i18n';
import { SHARE_SCHEMA } from './image-add-text.share';

/** Lato lungo massimo dell'anteprima: l'esportazione usa sempre la risoluzione originale. */
const PREVIEW_MAX = 1400;

type ColorKey = 'color' | 'outlineColor' | 'boxColor';
type FlagKey = 'bold' | 'italic' | 'uppercase' | 'box';

@Component({
  selector: 'app-image-add-text',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-add-text.page.html',
  styleUrl: './image-add-text.page.scss',
})
export class ImageAddTextPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly fonts = FONTS;
  protected readonly limits = LIMITS;
  protected readonly maxLayers = MAX_LAYERS;
  protected readonly maxText = MAX_TEXT;

  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');
  protected readonly fileName = signal('');
  protected readonly source = signal<{ width: number; height: number } | null>(null);
  private bitmap: ImageBitmap | null = null;
  /** Immagine ridotta, disegnata una volta sola al caricamento. */
  private base: HTMLCanvasElement | null = null;
  private measureCtx: CanvasRenderingContext2D | null = null;
  private loadId = 0;

  protected readonly layers = signal<Layer[]>([]);
  protected readonly selectedId = signal<number | null>(null);
  /** Stile mostrato nei comandi: quello del testo selezionato, usato anche per i nuovi. */
  protected readonly style = signal<TextStyle>({ ...DEFAULT_STYLE });
  private nextId = 1;
  private drag: { id: number; x: number; y: number; layer: Layer; w: number; h: number } | null = null;

  protected readonly format = signal<OutFormat>('png');
  protected readonly quality = signal(90);
  protected readonly formats: SegmentOption<OutFormat>[] = OUT_FORMATS.map((f) => ({ value: f, label: f === 'jpeg' ? 'JPEG' : f === 'png' ? 'PNG' : 'WebP' }));
  protected readonly aligns = computed<SegmentOption<Align>[]>(() => ALIGNS.map((a) => ({ value: a, label: this.i18n.t('iat.align.' + a) })));

  protected readonly selected = computed(() => this.layers().find((l) => l.id === this.selectedId()) ?? null);
  private readonly layouts = computed(() => {
    const src = this.source();
    const ctx = this.measureCtx;
    if (!this.browser || !src || !ctx) return [];
    const measure = (s: string, font: string) => {
      ctx.font = font;
      return ctx.measureText(s).width;
    };
    return this.layers().map((layer) => ({ layer, layout: layoutLayer(layer, src.width, src.height, measure) }));
  });
  protected readonly boxes = computed(() => {
    const src = this.source();
    if (!src) return [];
    return this.layouts().map(({ layer, layout }, i) => ({
      id: layer.id,
      n: i + 1,
      style: boxToPercent(layout.box, src.width, src.height),
      text: layer.text.replace(/\s+/g, ' ').trim().slice(0, 60) || this.i18n.t('iat.emptyText'),
    }));
  });
  protected readonly stageStyle = computed(() => {
    const s = this.source();
    return s ? { 'aspect-ratio': `${s.width} / ${s.height}`, width: `min(100%, calc(62vh * ${s.width / s.height}))` } : {};
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ ...this.style(), format: this.format(), quality: this.quality() });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const next: Record<string, unknown> = { ...this.style() };
    for (const key of Object.keys(DEFAULT_STYLE)) if (s[key] !== undefined) next[key] = s[key];
    // i valori sono già validati dallo schema del link
    this.applyStyle(next as unknown as TextStyle);
    if (OUT_FORMATS.includes(s['format'] as OutFormat)) this.format.set(s['format'] as OutFormat);
    if (typeof s['quality'] === 'number') this.quality.set(s['quality']);
  }

  constructor() {
    this.i18n.register(IAT_DICTIONARIES);
    effect(() => {
      const items = this.layouts();
      const src = this.source();
      const canvas = this.canvasRef()?.nativeElement;
      const base = this.base;
      if (!this.browser || !src || !canvas || !base) return;
      canvas.width = base.width;
      canvas.height = base.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(base, 0, 0);
      ctx.scale(base.width / src.width, base.height / src.height);
      for (const { layer, layout } of items) drawLayer(ctx, layer, layout);
    });
    inject(DestroyRef).onDestroy(() => {
      this.loadId++;
      this.bitmap?.close();
      this.bitmap = null;
    });
  }

  // ---- caricamento ----
  protected async onFiles(list: File[]): Promise<void> {
    const file = list.find((f) => /^image\/(jpeg|png|webp|gif)$/.test(f.type) || /\.(jpe?g|png|webp|gif)$/i.test(f.name));
    if (!file) {
      this.error.set(this.i18n.t('iat.err.notImage'));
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
        this.error.set(this.i18n.t('iat.err.tooBig', { max: MAX_PIXELS / 1_000_000 }));
        return;
      }
      const scale = Math.min(1, PREVIEW_MAX / Math.max(bmp.width, bmp.height));
      const base = document.createElement('canvas');
      base.width = Math.max(1, Math.round(bmp.width * scale));
      base.height = Math.max(1, Math.round(bmp.height * scale));
      base.getContext('2d')?.drawImage(bmp, 0, 0, base.width, base.height);
      this.measureCtx ??= document.createElement('canvas').getContext('2d');
      this.base = base;
      this.bitmap?.close();
      this.bitmap = bmp;
      this.fileName.set(file.name);
      this.source.set({ width: bmp.width, height: bmp.height });
      if (this.layers().length === 0) this.add();
    } catch {
      if (id === this.loadId) this.error.set(this.i18n.t('iat.err.decode', { name: file.name }));
    } finally {
      if (id === this.loadId) this.loading.set(false);
    }
  }

  // ---- testi ----
  protected add(): void {
    const n = this.layers().length;
    if (n >= MAX_LAYERS) return;
    // ogni nuovo testo un po' più in basso, per non coprire i precedenti
    const layer = newLayer(this.nextId++, this.i18n.t('iat.defaultText'), this.style(), { y: 0.5 + ((n % 4) * 12) / 100 });
    this.layers.update((list) => [...list, layer]);
    this.selectedId.set(layer.id);
  }
  protected duplicate(): void {
    const sel = this.selected();
    if (!sel || this.layers().length >= MAX_LAYERS) return;
    const copy: Layer = { ...sel, id: this.nextId++, y: clampUnit(sel.y + (sel.y > 0.8 ? -0.1 : 0.1)) };
    this.layers.update((list) => [...list, copy]);
    this.selectedId.set(copy.id);
  }
  protected remove(id: number): void {
    this.layers.update((list) => list.filter((l) => l.id !== id));
    if (this.selectedId() === id) this.selectedId.set(null);
  }
  protected clearAll(): void {
    this.layers.set([]);
    this.selectedId.set(null);
    this.status.set('');
  }
  protected select(id: number): void {
    this.selectedId.set(id);
    const layer = this.layers().find((l) => l.id === id);
    if (layer) this.style.set(pickStyle(layer));
  }
  /** Stile meme: i primi due testi diventano quelli in alto e in basso, gli altri restano. */
  protected meme(): void {
    const [first, second, ...rest] = this.layers();
    const [top, bottom] = memeLayers([this.nextId++, this.nextId++], first?.text ?? this.i18n.t('iat.meme.top'), second?.text ?? this.i18n.t('iat.meme.bottom'));
    this.layers.set([top, bottom, ...rest]);
    this.select(top.id);
  }

  protected setText(text: string): void {
    this.patch(this.selectedId(), { text: text.slice(0, MAX_TEXT) });
  }
  private patch(id: number | null, change: Partial<Layer>): void {
    if (id !== null) this.layers.update((list) => list.map((l) => (l.id === id ? { ...l, ...change } : l)));
  }
  private applyStyle(change: Partial<TextStyle>): void {
    this.style.update((s) => ({ ...s, ...change }));
    this.patch(this.selectedId(), change);
  }
  protected setFont(font: FontId): void {
    this.applyStyle({ font });
  }
  protected setAlign(align: Align): void {
    this.applyStyle({ align });
  }
  protected setNumber(key: NumericKey, raw: string): void {
    this.applyStyle({ [key]: clampNumber(Number(raw), key) });
  }
  protected setColor(key: ColorKey, value: string): void {
    if (isHexColor(value)) this.applyStyle({ [key]: value });
  }
  protected setFlag(key: FlagKey, value: boolean): void {
    this.applyStyle({ [key]: value });
  }

  // ---- spostamento ----
  protected onKey(e: KeyboardEvent, id: number): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = arrowStep(e.key, e.shiftKey);
    const layer = this.layers().find((l) => l.id === id);
    if (step && layer) {
      e.preventDefault();
      this.select(id);
      this.patch(id, moveBy(layer, step[0], step[1]));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.remove(id);
    }
  }
  protected onPointerDown(e: PointerEvent, id: number): void {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    const stage = el.parentElement?.getBoundingClientRect();
    const layer = this.layers().find((l) => l.id === id);
    if (!stage || !layer || !stage.width || !stage.height) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    this.select(id);
    this.drag = { id, x: e.clientX, y: e.clientY, layer, w: stage.width, h: stage.height };
  }
  protected onPointerMove(e: PointerEvent): void {
    const d = this.drag;
    if (d) this.patch(d.id, moveBy(d.layer, (e.clientX - d.x) / d.w, (e.clientY - d.y) / d.h));
  }
  protected onPointerUp(): void {
    this.drag = null;
  }

  // ---- esportazione alla risoluzione originale ----
  protected async download(): Promise<void> {
    const bmp = this.bitmap;
    if (!bmp || this.working()) return;
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    const canvas = document.createElement('canvas');
    try {
      const fmt = this.format();
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('canvas');
      if (fmt === 'jpeg') {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, bmp.width, bmp.height);
      }
      ctx.drawImage(bmp, 0, 0);
      for (const { layer, layout } of this.layouts()) drawLayer(ctx, layer, layout);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, MIME[fmt], this.quality() / 100));
      // un formato non supportato dal browser (WebP in alcuni) ricade in PNG: meglio dirlo
      if (!blob || blob.type !== MIME[fmt]) throw new Error('encode');
      const name = outputName(this.fileName(), this.i18n.lang() === 'en' ? 'text' : 'testo', fmt);
      saveBytes(blob, name, MIME[fmt]);
      this.status.set(this.i18n.t('iat.done', { name, w: bmp.width, h: bmp.height }));
    } catch {
      this.error.set(this.i18n.t('iat.err.export'));
    } finally {
      canvas.width = 0;
      this.working.set(false);
    }
  }
}
