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
import { MAX_FILE_BYTES } from '../image-compressor/image-compressor';
import { MAX_PIXELS, MAX_TEXT, arrowStep, drawLayer, layoutLayer, moveBy, outputName } from '../image-add-text/image-add-text';
import { isHexColor } from '../image-redact/image-redact';
import {
  DEFAULT_STYLE, LIMITS, MAX_BAR_TEXT, MAX_CAPTIONS, MEME_FONTS, OUT_FORMATS, clampValue, layoutBar, newCaption, overlayStyle, toLayer,
  type Caption, type CaptionSlot, type MemeFont, type MemeStyle, type OutFormat,
} from './meme-generator';
import { MEM_DICTIONARIES } from './meme-generator.i18n';
import { SHARE_SCHEMA } from './meme-generator.share';

/** Lato lungo massimo dell'anteprima: l'esportazione usa sempre la risoluzione originale. */
const PREVIEW_MAX = 1400;
type ColorKey = 'color' | 'outlineColor';
type CaptionKey = 'x' | 'y' | 'size' | 'width';

@Component({
  selector: 'app-meme-generator',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './meme-generator.page.html',
  styleUrl: './meme-generator.page.scss',
})
export class MemeGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('preview');

  protected readonly fonts = MEME_FONTS;
  protected readonly limits = LIMITS;
  protected readonly maxCaptions = MAX_CAPTIONS;
  protected readonly maxText = MAX_TEXT;
  protected readonly maxBarText = MAX_BAR_TEXT;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly captions = signal<Caption[]>([newCaption(1, 'top'), newCaption(2, 'bottom')]);
  protected readonly selectedId = signal(1);
  protected readonly style = signal<MemeStyle>({ ...DEFAULT_STYLE });
  protected readonly barText = signal('');
  protected readonly barSize = signal(8);
  protected readonly format = signal<OutFormat>('jpeg');
  protected readonly quality = signal(90);
  protected readonly formats: SegmentOption<OutFormat>[] = OUT_FORMATS.map((f) => ({ value: f, label: f.toUpperCase() }));

  protected readonly source = signal<{ width: number; height: number; name: string } | null>(null);
  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');

  private bitmap: ImageBitmap | null = null;
  /** Foto ridotta, disegnata una volta sola al caricamento. */
  private base: HTMLCanvasElement | null = null;
  private measureCtx: CanvasRenderingContext2D | null = null;
  private loadId = 0;
  private nextId = 3;
  private drag: { id: number; x: number; y: number; caption: Caption; w: number; h: number } | null = null;

  protected readonly selected = computed(() => this.captions().find((c) => c.id === this.selectedId()) ?? null);

  protected readonly scene = computed(() => {
    const src = this.source();
    const ctx = this.measureCtx;
    if (!this.browser || !src || !ctx) return null;
    const measure = (s: string, font: string) => {
      ctx.font = font;
      return ctx.measureText(s).width;
    };
    const style = this.style();
    return {
      src,
      bar: layoutBar(this.barText(), this.barSize(), src.width, src.height, measure),
      items: this.captions().map((caption) => {
        const layer = toLayer(caption, style);
        return { layer, layout: layoutLayer(layer, src.width, src.height, measure) };
      }),
    };
  });

  protected readonly boxes = computed(() => {
    const scene = this.scene();
    if (!scene) return [];
    const { src, bar, items } = scene;
    return items.map(({ layer, layout }, i) => ({
      id: layer.id,
      n: i + 1,
      empty: layer.text.trim() === '',
      style: overlayStyle(layout.box, src.width, src.height, bar.height),
    }));
  });
  protected readonly stageStyle = computed(() => {
    const scene = this.scene();
    if (!scene) return {};
    const { width, height } = scene.src;
    const total = height + scene.bar.height;
    return { 'aspect-ratio': `${width} / ${total}`, width: `min(100%, calc(62vh * ${width / total}))` };
  });

  protected readonly shareState = (): ShareData => ({ ...this.style(), barSize: this.barSize(), format: this.format(), quality: this.quality() });

  constructor() {
    this.i18n.register(MEM_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.loadId++;
      this.bitmap?.close();
      this.bitmap = null;
    });
    effect(() => {
      const scene = this.scene();
      const canvas = this.canvasRef()?.nativeElement;
      const base = this.base;
      if (!this.browser || !scene || !canvas || !base) return;
      this.paint(canvas, base, base.width / scene.src.width, scene, this.format());
    });
  }

  /** Disegna fascia, foto e scritte; `k` è il rapporto fra il canvas e l'immagine originale. */
  private paint(canvas: HTMLCanvasElement, image: CanvasImageSource, k: number, scene: NonNullable<ReturnType<MemeGeneratorPage['scene']>>, format: OutFormat): void {
    const { src, bar, items } = scene;
    canvas.width = Math.max(1, Math.round(src.width * k));
    canvas.height = Math.max(1, Math.round((src.height + bar.height) * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    // bianco ovunque: fa da fascia e da fondo per il JPEG di foto con trasparenza
    if (bar.height > 0 || format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.scale(k, k);
    ctx.drawImage(image, 0, bar.height, src.width, src.height);
    ctx.fillStyle = '#000000';
    ctx.font = bar.font;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const line of bar.lines) ctx.fillText(line.text, line.x, line.y);
    ctx.translate(0, bar.height);
    for (const { layer, layout } of items) drawLayer(ctx, layer, layout);
  }

  protected async onFiles(list: File[]): Promise<void> {
    const file = list[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type) && !/\.(jpe?g|png|webp|gif)$/i.test(file.name)) return this.error.set(this.i18n.t('mem.err.type'));
    if (file.size > MAX_FILE_BYTES) return this.error.set(this.i18n.t('mem.err.size', { max: MAX_FILE_BYTES / 1024 / 1024 }));
    const id = ++this.loadId;
    this.error.set('');
    this.status.set('');
    this.loading.set(true);
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (id !== this.loadId) return bmp.close();
      if (bmp.width * bmp.height > MAX_PIXELS) {
        bmp.close();
        this.error.set(this.i18n.t('mem.err.big', { max: MAX_PIXELS / 1_000_000 }));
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
      this.source.set({ width: bmp.width, height: bmp.height, name: file.name });
    } catch {
      if (id === this.loadId) this.error.set(this.i18n.t('mem.err.decode', { name: file.name }));
    } finally {
      if (id === this.loadId) this.loading.set(false);
    }
  }

  // ---- scritte ----
  protected add(slot: CaptionSlot): void {
    if (this.captions().length >= MAX_CAPTIONS) return;
    const caption = newCaption(this.nextId++, slot);
    this.status.set('');
    this.captions.update((list) => [...list, caption]);
    this.selectedId.set(caption.id);
  }
  protected remove(id: number): void {
    this.status.set('');
    this.captions.update((list) => list.filter((c) => c.id !== id));
    if (this.selectedId() === id) this.selectedId.set(this.captions()[0]?.id ?? 0);
  }
  private patch(id: number, change: Partial<Caption>): void {
    this.status.set('');
    this.captions.update((list) => list.map((c) => (c.id === id ? { ...c, ...change } : c)));
  }
  protected setText(id: number, text: string): void {
    this.patch(id, { text: text.slice(0, MAX_TEXT) });
  }
  protected setValue(key: CaptionKey, raw: string): void {
    const c = this.selected();
    if (!c || raw.trim() === '') return;
    const position = key === 'x' || key === 'y';
    const n = clampValue(raw, position ? 'position' : key, position ? c[key] * 100 : c[key]);
    this.patch(c.id, { [key]: position ? n / 100 : n });
  }
  protected percent(v: number): number {
    return Math.round(v * 100);
  }

  // ---- stile ----
  private patchStyle(change: Partial<MemeStyle>): void {
    this.status.set('');
    this.style.update((s) => ({ ...s, ...change }));
  }
  protected setFont(font: MemeFont): void {
    this.patchStyle({ font });
  }
  protected setColor(key: ColorKey, value: string): void {
    if (isHexColor(value)) this.patchStyle({ [key]: value });
  }
  protected setOutline(v: string): void {
    this.patchStyle({ outline: clampValue(v, 'outline', this.style().outline) });
  }
  protected setUppercase(uppercase: boolean): void {
    this.patchStyle({ uppercase });
  }
  protected setBarText(v: string): void {
    this.status.set('');
    this.barText.set(v.slice(0, MAX_BAR_TEXT));
  }
  protected setBarSize(v: string): void {
    this.barSize.set(clampValue(v, 'barSize', this.barSize()));
  }
  protected clearAll(): void {
    this.captions.set([newCaption(this.nextId++, 'top'), newCaption(this.nextId++, 'bottom')]);
    this.selectedId.set(this.captions()[0].id);
    this.barText.set('');
    this.status.set('');
    this.error.set('');
  }

  protected restoreShared(data: ShareData): void {
    // i valori sono già validati dallo schema del link
    const next: Record<string, unknown> = { ...this.style() };
    for (const key of Object.keys(DEFAULT_STYLE)) if (data[key] !== undefined) next[key] = data[key];
    this.style.set(next as unknown as MemeStyle);
    if (typeof data['barSize'] === 'number') this.barSize.set(data['barSize']);
    if (OUT_FORMATS.includes(data['format'] as OutFormat)) this.format.set(data['format'] as OutFormat);
    if (typeof data['quality'] === 'number') this.quality.set(data['quality']);
  }

  // ---- spostamento ----
  protected onKey(e: KeyboardEvent, id: number): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = arrowStep(e.key, e.shiftKey);
    const caption = this.captions().find((c) => c.id === id);
    if (!step || !caption) return;
    e.preventDefault();
    this.selectedId.set(id);
    this.patch(id, moveBy(toLayer(caption, this.style()), step[0], step[1]));
  }
  protected onPointerDown(e: PointerEvent, id: number): void {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    const stage = el.parentElement?.getBoundingClientRect();
    const caption = this.captions().find((c) => c.id === id);
    const scene = this.scene();
    if (!stage || !caption || !scene || !stage.width || !stage.height) return;
    e.preventDefault();
    el.focus({ preventScroll: true });
    el.setPointerCapture(e.pointerId);
    this.selectedId.set(id);
    // le frazioni si riferiscono alla sola foto, senza la fascia
    const imageHeight = (stage.height * scene.src.height) / (scene.src.height + scene.bar.height);
    this.drag = { id, x: e.clientX, y: e.clientY, caption, w: stage.width, h: imageHeight };
  }
  protected onPointerMove(e: PointerEvent): void {
    const d = this.drag;
    if (d) this.patch(d.id, moveBy(toLayer(d.caption, this.style()), (e.clientX - d.x) / d.w, (e.clientY - d.y) / d.h));
  }
  protected onPointerUp(): void {
    this.drag = null;
  }

  // ---- esportazione alla risoluzione originale ----
  protected async download(): Promise<void> {
    const bmp = this.bitmap;
    const scene = this.scene();
    const src = this.source();
    if (!bmp || !scene || !src || this.working()) return;
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    const canvas = document.createElement('canvas');
    try {
      const format = this.format();
      const mime = `image/${format}`;
      this.paint(canvas, bmp, 1, scene, format);
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, format === 'jpeg' ? this.quality() / 100 : undefined));
      if (!blob || blob.type !== mime) throw new Error('encode');
      const name = outputName(src.name, 'meme', format);
      saveBytes(blob, name, mime);
      this.status.set(this.i18n.t('mem.done', { name, w: canvas.width, h: canvas.height }));
    } catch {
      this.error.set(this.i18n.t('mem.err.export'));
    } finally {
      canvas.width = 0;
      this.working.set(false);
    }
  }
}
