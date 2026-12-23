// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { zip } from 'fflate';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { bindSvgPreview } from '../../shared/svg-preview';
import {
  FONT_STACK, FORMATS, MAX_BATCH, MAX_DATA_URI_AREA, MAX_SIDE, MAX_TEXT, MIME, PRESETS, bestTextColor, buildSvg, checkBatch, checkSize,
  contrastLevel, contrastRatio, fileName, fontSizeFor, formatRatio, htmlSnippet, labelFor, normalizeHex, parseSizeList, svgDataUri, uniqueNames,
  type Format, type Size,
} from './placeholder-image-generator';
import { PLH_DICTIONARIES } from './placeholder-image-generator.i18n';
import { SHARE_SCHEMA } from './placeholder-image-generator.share';

type Mode = 'single' | 'batch';

@Component({
  selector: 'app-placeholder-image-generator',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './placeholder-image-generator.page.html',
  styleUrl: './placeholder-image-generator.page.scss',
})
export class PlaceholderImageGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly mode = signal<Mode>('single');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'single', label: this.i18n.t('plh.mode.single') },
    { value: 'batch', label: this.i18n.t('plh.mode.batch') },
  ]);
  protected readonly wText = signal('800');
  protected readonly hText = signal('600');
  protected readonly bgText = signal('#2563eb');
  protected readonly fgText = signal('#ffffff');
  protected readonly text = signal('');
  protected readonly format = signal<Format>('png');
  protected readonly quality = signal(90);
  protected readonly listText = signal('1280x720\n800x600\n600x600\n728x90');
  protected readonly presets = PRESETS;
  protected readonly formats = FORMATS;
  protected readonly maxSide = MAX_SIDE;
  protected readonly maxText = MAX_TEXT;
  protected readonly maxBatch = MAX_BATCH;
  protected readonly busy = signal(false);
  protected readonly notice = signal('');
  protected readonly previewUrl = signal<string | null>(null);
  /** Data URI del raster (solo per immagini piccole), calcolato in modo asincrono. */
  protected readonly rasterUri = signal('');

  protected readonly formatOptions = computed<SegmentOption<Format>[]>(() =>
    FORMATS.map((f) => ({ value: f, label: f.toUpperCase() })),
  );

  protected readonly sizeResult = computed(() => {
    const w = this.wText().trim();
    const h = this.hText().trim();
    if (!/^\d{1,6}$/.test(w) || !/^\d{1,6}$/.test(h)) return { ok: false as const, error: 'format' as const };
    return checkSize(Number(w), Number(h));
  });
  protected readonly sizeError = computed(() => {
    const r = this.sizeResult();
    return r.ok ? '' : this.i18n.t(`plh.err.${r.error}`, { max: MAX_SIDE });
  });
  protected readonly size = computed<Size | null>(() => {
    const r = this.sizeResult();
    return r.ok ? r.size : null;
  });

  protected readonly bg = computed(() => normalizeHex(this.bgText()));
  protected readonly fg = computed(() => normalizeHex(this.fgText()));
  protected readonly bgError = computed(() => (this.bg() ? '' : this.i18n.t('plh.err.color')));
  protected readonly fgError = computed(() => (this.fg() ? '' : this.i18n.t('plh.err.color')));
  protected readonly ratio = computed(() => {
    const b = this.bg();
    const f = this.fg();
    return b && f ? contrastRatio(b, f) : null;
  });
  protected readonly ratioText = computed(() => {
    const r = this.ratio();
    return r === null ? '' : formatRatio(r, this.i18n.lang());
  });
  protected readonly level = computed(() => {
    const r = this.ratio();
    return r === null ? null : contrastLevel(r);
  });
  protected readonly bestFg = computed(() => {
    const b = this.bg();
    return b ? bestTextColor(b) : null;
  });

  /** Dimensioni, colori validi: l'immagine si può generare. */
  protected readonly valid = computed(() => this.size() !== null && this.bg() !== null && this.fg() !== null);
  protected readonly label = computed(() => {
    const s = this.size();
    return s ? labelFor(this.text(), s.w, s.h) : '';
  });
  protected readonly svg = computed(() => {
    const s = this.size();
    const b = this.bg();
    const f = this.fg();
    return s && b && f ? buildSvg(s.w, s.h, b, f, this.text()) : '';
  });
  protected readonly fileLabel = computed(() => {
    const s = this.size();
    return s ? fileName(s.w, s.h, this.format()) : '';
  });
  protected readonly dataUriAllowed = computed(() => {
    const s = this.size();
    return s !== null && (this.format() === 'svg' || s.w * s.h <= MAX_DATA_URI_AREA);
  });
  protected readonly dataUri = computed(() => {
    if (!this.valid() || !this.dataUriAllowed()) return '';
    return this.format() === 'svg' ? svgDataUri(this.svg()) : this.rasterUri();
  });
  protected readonly snippet = computed(() => {
    const s = this.size();
    const uri = this.dataUri();
    return s && uri ? htmlSnippet(uri, s.w, s.h, this.label()) : '';
  });
  protected readonly qualityUsed = computed(() => this.format() === 'jpg' || this.format() === 'webp');

  // --- serie ---
  protected readonly batchLines = computed(() => parseSizeList(this.listText()));
  protected readonly batchErrors = computed(() =>
    this.batchLines()
      .filter((l) => !l.result.ok)
      .map((l) => ({
        line: l.line,
        text: l.text,
        message: this.i18n.t(`plh.err.${l.result.ok ? 'format' : l.result.error}`, { max: MAX_SIDE }),
      })),
  );
  protected readonly batchSizes = computed<Size[]>(() =>
    this.batchLines().flatMap((l) => (l.result.ok ? [l.result.size] : [])),
  );
  protected readonly batchProblem = computed(() => {
    const p = checkBatch(this.batchSizes());
    return p ? this.i18n.t(`plh.err.batch.${p}`, { max: MAX_BATCH }) : '';
  });
  protected readonly batchReady = computed(
    () => this.bg() !== null && this.fg() !== null && this.batchErrors().length === 0 && !this.batchProblem(),
  );

  // --- condivisione ---
  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({
    mode: this.mode(),
    w: this.size()?.w ?? 800,
    h: this.size()?.h ?? 600,
    bg: this.bg() ?? '#2563eb',
    fg: this.fg() ?? '#ffffff',
    text: this.text().slice(0, MAX_TEXT),
    format: this.format(),
    quality: this.quality(),
    list: this.listText().slice(0, 600),
  });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['mode'] === 'single' || s['mode'] === 'batch') this.mode.set(s['mode']);
    if (typeof s['w'] === 'number') this.wText.set(String(s['w']));
    if (typeof s['h'] === 'number') this.hText.set(String(s['h']));
    if (typeof s['bg'] === 'string') this.bgText.set(s['bg']);
    if (typeof s['fg'] === 'string') this.fgText.set(s['fg']);
    if (typeof s['text'] === 'string') this.text.set(s['text']);
    if (typeof s['format'] === 'string' && (FORMATS as readonly string[]).includes(s['format'])) this.format.set(s['format'] as Format);
    if (typeof s['quality'] === 'number') this.quality.set(s['quality']);
    if (typeof s['list'] === 'string') this.listText.set(s['list']);
  }

  constructor() {
    this.i18n.register(PLH_DICTIONARIES);
    bindSvgPreview(() => this.svg(), this.previewUrl);
    // data URI dei formati raster: si ricalcola quando cambiano le impostazioni (solo immagini piccole)
    effect((onCleanup) => {
      const s = this.size();
      const b = this.bg();
      const f = this.fg();
      const fmt = this.format();
      const q = this.quality();
      const t = this.text();
      // il data URI di prima non deve restare con le dimensioni o i colori nuovi mentre si ridisegna
      this.rasterUri.set('');
      if (!this.browser || fmt === 'svg' || !s || !b || !f || s.w * s.h > MAX_DATA_URI_AREA) {
        return;
      }
      let stale = false;
      onCleanup(() => (stale = true));
      this.renderBlob(s, b, f, t, fmt, q)
        .then(blobToDataUri)
        .then((uri) => { if (!stale) this.rasterUri.set(uri); })
        .catch(() => undefined); // senza data URI lo snippet resta vuoto
    });
  }

  protected setWidth(v: string): void {
    this.wText.set(v);
  }
  protected setHeight(v: string): void {
    this.hText.set(v);
  }
  protected setPreset(p: { w: number; h: number }): void {
    this.wText.set(String(p.w));
    this.hText.set(String(p.h));
  }
  protected isPreset(p: { w: number; h: number }): boolean {
    return this.wText() === String(p.w) && this.hText() === String(p.h);
  }
  protected swap(): void {
    const w = this.wText();
    this.wText.set(this.hText());
    this.hText.set(w);
  }
  protected setBg(v: string): void {
    this.bgText.set(v);
  }
  protected setFg(v: string): void {
    this.fgText.set(v);
  }
  protected autoContrast(): void {
    const best = this.bestFg();
    if (best) this.fgText.set(best);
  }
  protected setQuality(v: string): void {
    const n = Math.round(Number(v));
    if (Number.isFinite(n)) this.quality.set(Math.min(100, Math.max(10, n)));
  }
  protected levelLabel(): string {
    const l = this.level();
    return l ? this.i18n.t(`plh.level.${l}`) : '';
  }
  protected clear(): void {
    this.wText.set('800');
    this.hText.set('600');
    this.bgText.set('#2563eb');
    this.fgText.set('#ffffff');
    this.text.set('');
    this.format.set('png');
    this.quality.set(90);
    this.listText.set('1280x720\n800x600\n600x600\n728x90');
    this.notice.set('');
  }

  /** Disegna l'immagine in un canvas e la codifica nel formato richiesto (non per SVG). */
  private async renderBlob(s: Size, bg: string, fg: string, text: string, fmt: Format, quality: number): Promise<Blob> {
    if (fmt === 'svg') return new Blob([buildSvg(s.w, s.h, bg, fg, text)], { type: MIME.svg });
    const canvas = document.createElement('canvas');
    canvas.width = s.w;
    canvas.height = s.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    const label = labelFor(text, s.w, s.h);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, s.w, s.h);
    ctx.fillStyle = fg;
    ctx.font = `700 ${fontSizeFor(s.w, s.h, label)}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, s.w / 2, s.h / 2);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, MIME[fmt], quality / 100));
    // a canvas troppo grandi per il browser toBlob restituisce null
    canvas.width = canvas.height = 0;
    if (!blob || blob.type !== MIME[fmt]) throw new Error('encode');
    return blob;
  }

  protected async download(): Promise<void> {
    const s = this.size();
    const b = this.bg();
    const f = this.fg();
    if (!this.browser || !s || !b || !f || this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    try {
      const blob = await this.renderBlob(s, b, f, this.text(), this.format(), this.quality());
      saveBytes(blob, fileName(s.w, s.h, this.format()), MIME[this.format()]);
      this.notice.set(this.i18n.t('plh.done.one', { name: fileName(s.w, s.h, this.format()) }));
    } catch {
      this.notice.set(this.i18n.t('plh.err.encode'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async downloadZip(): Promise<void> {
    const b = this.bg();
    const f = this.fg();
    if (!this.browser || !b || !f || !this.batchReady() || this.busy()) return;
    this.busy.set(true);
    this.notice.set('');
    try {
      const fmt = this.format();
      const sizes = this.batchSizes();
      const names = uniqueNames(sizes.map((s) => fileName(s.w, s.h, fmt)));
      const tree: Record<string, [Uint8Array, { level: 0 }]> = {};
      // un'immagine alla volta: la memoria resta contenuta
      for (let i = 0; i < sizes.length; i++) {
        const blob = await this.renderBlob(sizes[i], b, f, this.text(), fmt, this.quality());
        tree[names[i]] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
      }
      const out = await new Promise<Uint8Array>((resolve, reject) => zip(tree, (err, data) => (err ? reject(err) : resolve(data))));
      saveBytes(out, 'placeholders.zip', 'application/zip');
      this.notice.set(this.i18n.t('plh.done.zip', { n: sizes.length }));
    } catch {
      this.notice.set(this.i18n.t('plh.err.encode'));
    } finally {
      this.busy.set(false);
    }
  }

  protected previewStyle(): string {
    const s = this.size();
    return s ? `aspect-ratio: ${s.w} / ${s.h}` : '';
  }
}

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}
