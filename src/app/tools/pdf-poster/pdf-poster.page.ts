// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { formatBytes } from '../../shared/text-stats';
import { baseNameOf, downloadPdf, loadPdfFile } from '../pdf-common/pdf-file';
import { PDF_COMMON_DICTIONARIES } from '../pdf-common/pdf-common.i18n';
import { openPdf, renderThumb } from '../pdf-tools/pdf-thumbs';
import {
  DEFAULTS, LABELS_MIN_MM, LIMITS, MARKS_MIN_MM, MAX_SHEETS, MAX_SIDE_SHEETS, MM, PT_PER_PX,
  buildPoster, jpegOrientation, pdfPageSize, planPoster,
  type Mode, type Orientation, type Paper, type PosterOptions, type PosterSource,
} from './pdf-poster';
import { PDF_POSTER_DICTIONARIES } from './pdf-poster.i18n';
import { SHARE_SCHEMA } from './pdf-poster.share';

const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;
const ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp,.pdf,.png,.jpg,.jpeg,.webp';

interface Loaded {
  name: string;
  base: string;
  pages: number;
  /** Pagina scelta, da 1 (sempre 1 per le immagini). */
  page: number;
  /** Misure dell'originale in punti. */
  width: number;
  height: number;
  source: PosterSource;
  /** Object URL della miniatura per lo schema dei fogli. */
  thumb: string;
}

type NumberField = 'cols' | 'rows' | 'scale' | 'marginMm' | 'overlapMm';

@Component({
  selector: 'app-pdf-poster',
  imports: [FileDrop, Icon, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './pdf-poster.page.html',
  styleUrl: './pdf-poster.page.scss',
})
export class PdfPosterPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  protected readonly accept = ACCEPT;
  protected readonly limits = LIMITS;
  protected readonly maxSide = MAX_SIDE_SHEETS;
  protected readonly papers: Paper[] = ['A4', 'A3', 'Letter'];
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly options = signal<PosterOptions>({ ...DEFAULTS });
  protected readonly file = signal<Loaded | null>(null);
  protected readonly loading = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly done = signal('');

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'sheets', label: this.i18n.t('ppo.mode.sheets') },
    { value: 'scale', label: this.i18n.t('ppo.mode.scale') },
  ]);
  protected readonly orientations = computed<SegmentOption<Orientation>[]>(() => [
    { value: 'auto', label: this.i18n.t('ppo.o.auto') },
    { value: 'portrait', label: this.i18n.t('ppo.o.portrait') },
    { value: 'landscape', label: this.i18n.t('ppo.o.landscape') },
  ]);

  private readonly result = computed(() => {
    const f = this.file();
    return f ? planPoster(f.width, f.height, this.options()) : null;
  });
  protected readonly plan = computed(() => {
    const r = this.result();
    return r?.ok ? r.plan : null;
  });
  protected readonly planError = computed(() => {
    const r = this.result();
    return r && !r.ok ? r.error : null;
  });
  protected readonly planErrorText = computed(() => {
    const e = this.planError();
    return e ? this.i18n.t('ppo.err.' + e, { max: e === 'tooMany' ? MAX_SHEETS : MAX_SIDE_SHEETS }) : '';
  });

  protected readonly summary = computed(() => {
    const p = this.plan();
    if (!p) return '';
    const cm = (pt: number) => new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 1 }).format(pt / MM / 10);
    return this.i18n.t('ppo.summary', {
      sheets: p.tiles.length,
      cols: p.cols,
      rows: p.rows,
      w: cm(p.poster.width),
      h: cm(p.poster.height),
      scale: Math.round(p.scale * 100),
    });
  });
  /** Risoluzione effettiva di un'immagine alla dimensione di stampa. */
  protected readonly dpi = computed(() => {
    const f = this.file();
    const p = this.plan();
    if (!f || !p || f.source.kind === 'pdf') return 0;
    return Math.round((f.source.width / p.poster.width) * 72);
  });
  /** Schema in SVG: la composizione con il poster e le aree stampate dei fogli. */
  protected readonly sketch = computed(() => {
    const p = this.plan();
    if (!p) return null;
    const pad = p.width * 0.01;
    return {
      viewBox: `${-pad} ${-pad} ${p.width + 2 * pad} ${p.height + 2 * pad}`,
      poster: p.poster,
      font: Math.min(p.areaWidth, p.areaHeight) * 0.16,
      tiles: p.tiles.map((t, i) => ({ n: i + 1, x: t.x, y: t.y, w: p.areaWidth, h: p.areaHeight })),
    };
  });
  protected readonly marksOff = computed(() => this.options().marks && this.options().marginMm < MARKS_MIN_MM);
  protected readonly labelsOff = computed(() => this.options().labels && this.options().marginMm < LABELS_MIN_MM);

  protected readonly shareState = (): ShareData => {
    const o = this.options();
    const n = (v: number, r: { min: number; max: number }, d: number) => (v >= r.min && v <= r.max ? v : d);
    const side = { min: 1, max: MAX_SIDE_SHEETS };
    return {
      paper: o.paper,
      orientation: o.orientation,
      mode: o.mode,
      cols: n(o.cols, side, DEFAULTS.cols),
      rows: n(o.rows, side, DEFAULTS.rows),
      scale: n(o.scale, LIMITS.scale, DEFAULTS.scale),
      margin: n(o.marginMm, LIMITS.marginMm, DEFAULTS.marginMm),
      overlap: n(o.overlapMm, LIMITS.overlapMm, DEFAULTS.overlapMm),
      marks: o.marks,
      labels: o.labels,
    };
  };

  /** Numero dell'ultimo caricamento richiesto: i risultati vecchi vengono scartati. */
  private generation = 0;

  constructor() {
    this.i18n.register(PDF_COMMON_DICTIONARIES);
    this.i18n.register(PDF_POSTER_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.generation++;
      this.dropThumb();
    });
  }

  protected patch(p: Partial<PosterOptions>): void {
    this.options.update((o) => ({ ...o, ...p }));
    this.done.set('');
  }

  protected setNumber(key: NumberField, raw: string): void {
    this.patch({ [key]: raw.trim() === '' ? NaN : Number(raw) });
  }

  protected shown(v: number): number | '' {
    return Number.isFinite(v) ? v : '';
  }

  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    const next: Record<string, unknown> = {};
    for (const k of ['paper', 'orientation', 'mode', 'cols', 'rows', 'scale', 'marks', 'labels']) if (s[k] !== undefined) next[k] = s[k];
    if (s['margin'] !== undefined) next['marginMm'] = s['margin'];
    if (s['overlap'] !== undefined) next['overlapMm'] = s['overlap'];
    this.patch(next as Partial<PosterOptions>);
  }

  private dropThumb(): void {
    const t = this.file()?.thumb;
    if (t) URL.revokeObjectURL(t);
  }

  protected clear(): void {
    this.generation++;
    this.dropThumb();
    this.file.set(null);
    this.loading.set(false);
    this.error.set('');
    this.done.set('');
  }

  protected async pick(file: File): Promise<void> {
    if (!this.browser) return;
    this.clear();
    const gen = this.generation;
    this.loading.set(true);
    try {
      const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const loaded = isPdf ? await this.readPdf(file) : await this.readImage(file);
      if (gen !== this.generation) {
        if (typeof loaded !== 'string') URL.revokeObjectURL(loaded.thumb);
        return;
      }
      if (typeof loaded === 'string') this.error.set(loaded);
      else this.file.set(loaded);
    } catch {
      if (gen === this.generation) this.error.set(this.i18n.t('ppo.err.read'));
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }

  /** Cambia la pagina del PDF da stampare. */
  protected async setPage(input: HTMLInputElement): Promise<void> {
    const f = this.file();
    if (!f || f.source.kind !== 'pdf') return;
    const page = Math.min(f.pages, Math.max(1, Math.floor(Number(input.value)) || 1));
    input.value = String(page);
    if (page === f.page) return;
    const gen = ++this.generation;
    this.done.set('');
    this.error.set('');
    this.loading.set(true);
    try {
      const next = await this.pdfPage(f.name, f.source.bytes, f.pages, page);
      if (gen !== this.generation) {
        URL.revokeObjectURL(next.thumb);
        return;
      }
      this.dropThumb();
      this.file.set(next);
    } catch {
      if (gen === this.generation) this.error.set(this.i18n.t('ppo.err.read'));
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }

  private async readPdf(file: File): Promise<Loaded | string> {
    const r = await loadPdfFile(file);
    if (!r.ok) return this.i18n.t('pc.err.' + r.error);
    return this.pdfPage(r.pdf.name, r.pdf.bytes, r.pdf.pages, 1);
  }

  private async pdfPage(name: string, bytes: Uint8Array, pages: number, page: number): Promise<Loaded> {
    const size = await pdfPageSize(bytes, page - 1);
    const doc = await openPdf(bytes.slice());
    let blob: Blob | null;
    try {
      blob = await renderThumb(doc, page - 1);
    } finally {
      void doc.loadingTask.destroy();
    }
    return { name, base: baseNameOf(name), pages, page, ...size, source: { kind: 'pdf', bytes, page: page - 1 }, thumb: blob ? URL.createObjectURL(blob) : '' };
  }

  private async readImage(file: File): Promise<Loaded | string> {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return this.i18n.t('ppo.err.type');
    if (file.size > MAX_IMAGE_BYTES) return this.i18n.t('ppo.err.big');
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      return this.i18n.t('ppo.err.read');
    }
    const { width, height } = bitmap;
    try {
      if (width * height > MAX_IMAGE_PIXELS) return this.i18n.t('ppo.err.big');
      let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
      let kind: 'png' | 'jpg' = file.type === 'image/png' ? 'png' : 'jpg';
      // pdf-lib non applica l'orientamento EXIF e non legge il WebP: in quei casi si ridisegna l'immagine
      if (file.type === 'image/webp' || (file.type === 'image/jpeg' && jpegOrientation(bytes) !== 1)) {
        kind = file.type === 'image/webp' ? 'png' : 'jpg';
        bytes = await this.encode(bitmap, kind);
      }
      return {
        name: file.name,
        base: file.name.replace(/\.[^.]+$/, ''),
        pages: 1,
        page: 1,
        width: width * PT_PER_PX,
        height: height * PT_PER_PX,
        source: { kind, bytes, width, height },
        thumb: URL.createObjectURL(file),
      };
    } finally {
      bitmap.close();
    }
  }

  private async encode(bitmap: ImageBitmap, kind: 'png' | 'jpg'): Promise<Uint8Array> {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, kind === 'png' ? 'image/png' : 'image/jpeg', 0.95));
    canvas.width = canvas.height = 0;
    if (!blob) throw new Error('encode');
    return new Uint8Array(await blob.arrayBuffer());
  }

  protected async download(): Promise<void> {
    const f = this.file();
    const plan = this.plan();
    if (!f || !plan || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.done.set('');
    try {
      const bytes = await buildPoster(f.source, plan, this.options(), (n, total, row, col) => this.i18n.t('ppo.label', { n, total, row, col }));
      const name = downloadPdf(bytes, f.base, { it: 'poster', en: 'poster' }, this.i18n.lang());
      this.done.set(this.i18n.t('pc.done', { name, size: formatBytes(bytes.length, this.i18n.locale()) }));
    } catch {
      this.error.set(this.i18n.t('pc.err.build'));
    } finally {
      this.busy.set(false);
    }
  }
}
