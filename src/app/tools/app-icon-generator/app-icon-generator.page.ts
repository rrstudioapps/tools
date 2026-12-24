// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, PLATFORM_ID, computed, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { validHexColor } from '../favicon-generator/favicon';
import { loadImageFile } from '../favicon-generator/favicon-render';
import { MAX_PIXELS } from '../image-filters/image-filters';
import {
  DEFAULT_SETTINGS, FITS, MAX_MARGIN, MAX_NAME, PLATFORMS, RECOMMENDED_SIDE, encodeRgbPng, iconSpecs, packageFiles,
  type Fit, type IconSettings, type Platform,
} from './app-icon-generator';
import { AIG_DICTIONARIES } from './app-icon-generator.i18n';
import { SHARE_SCHEMA } from './app-icon-generator.share';
import { drawIcon, type SourceImage } from './app-icon-render';

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml,.png,.jpg,.jpeg,.webp,.gif,.svg';
const MAX_BYTES = 20 * 1024 * 1024;
const PREVIEW = 192;

const canvasPng = (canvas: HTMLCanvasElement) =>
  new Promise<Uint8Array>((resolve, reject) =>
    canvas.toBlob((b) => (b ? void b.arrayBuffer().then((a) => resolve(new Uint8Array(a))) : reject(new Error('png'))), 'image/png'),
  );

/** Libera la memoria della bitmap caricata (gli SVG non ne hanno). */
function close(image: SourceImage): void {
  const first = image.levels[0];
  if (typeof ImageBitmap !== 'undefined' && first instanceof ImageBitmap) first.close();
}

@Component({
  selector: 'app-app-icon-generator',
  imports: [FileDrop, Icon, PrivacyNote, RouterLink, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app-icon-generator.page.html',
  styleUrl: './app-icon-generator.page.scss',
})
export class AppIconGeneratorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly iosRef = viewChild<ElementRef<HTMLCanvasElement>>('ios');
  private readonly androidRef = viewChild<ElementRef<HTMLCanvasElement>>('android');
  private readonly maskableRef = viewChild<ElementRef<HTMLCanvasElement>>('maskable');
  private readonly windowsRef = viewChild<ElementRef<HTMLCanvasElement>>('windows');

  protected readonly accept = ACCEPT;
  protected readonly platforms = PLATFORMS;
  protected readonly maxMargin = MAX_MARGIN;
  protected readonly maxName = MAX_NAME;
  protected readonly recommended = RECOMMENDED_SIDE;
  protected readonly shareSchema = SHARE_SCHEMA;

  protected readonly settings = signal<IconSettings>({ ...DEFAULT_SETTINGS });
  protected readonly chosen = signal<Record<Platform, boolean>>({ ios: true, android: true, pwa: true, windows: true });
  protected readonly source = signal<SourceImage | null>(null);
  protected readonly fileName = signal('');
  protected readonly loading = signal(false);
  protected readonly working = signal(false);
  protected readonly error = signal('');
  protected readonly status = signal('');

  private token = 0;
  private destroyed = false;

  protected readonly fits = computed<SegmentOption<Fit>[]>(() => FITS.map((f) => ({ value: f, label: this.i18n.t('aig.fit.' + f) })));
  protected readonly selected = computed(() => PLATFORMS.filter((p) => this.chosen()[p]));
  protected readonly small = computed(() => {
    const s = this.source();
    return !!s && !s.vector && Math.max(s.width, s.height) < RECOMMENDED_SIDE;
  });

  protected readonly shareState = (): ShareData => ({ ...this.settings(), ...this.chosen() });

  constructor() {
    this.i18n.register(AIG_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.token++;
      this.release();
    });
    effect(() => {
      const src = this.source();
      const settings = this.settings();
      const ios = this.iosRef()?.nativeElement;
      const android = this.androidRef()?.nativeElement;
      const maskable = this.maskableRef()?.nativeElement;
      const windows = this.windowsRef()?.nativeElement;
      if (!this.browser || !src || !ios || !android || !maskable || !windows) return;
      drawIcon(ios, { width: PREVIEW, height: PREVIEW, kind: 'plain', opaque: true }, src, settings);
      drawIcon(maskable, { width: PREVIEW, height: PREVIEW, kind: 'maskable', opaque: true }, src, settings);
      drawIcon(windows, { width: PREVIEW, height: PREVIEW, kind: 'plain' }, src, settings);
      this.drawAdaptive(android, src, settings);
    });
  }

  /** L'adattiva come la mostra il launcher: sfondo, primo piano e solo i 72 dp centrali su 108. */
  private drawAdaptive(canvas: HTMLCanvasElement, src: SourceImage, settings: IconSettings): void {
    const full = (PREVIEW * 108) / 72;
    const layer = document.createElement('canvas');
    drawIcon(layer, { width: full, height: full, kind: 'foreground' }, src, settings);
    canvas.width = canvas.height = PREVIEW;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = validHexColor(settings.background) ? settings.background : DEFAULT_SETTINGS.background;
    ctx.fillRect(0, 0, PREVIEW, PREVIEW);
    ctx.drawImage(layer, (PREVIEW - full) / 2, (PREVIEW - full) / 2);
  }

  protected async onFiles(list: File[]): Promise<void> {
    const file = list[0];
    // durante la creazione dello ZIP l'immagine in uso non si sostituisce
    if (!file || this.working()) return;
    this.status.set('');
    const svg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
    if (!svg && !/^image\/(png|jpeg|webp|gif)$/.test(file.type) && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) return this.error.set(this.i18n.t('aig.err.type'));
    if (file.size > MAX_BYTES) return this.error.set(this.i18n.t('aig.err.size', { max: MAX_BYTES / 1024 / 1024 }));
    const token = ++this.token;
    this.error.set('');
    this.loading.set(true);
    try {
      let image: SourceImage;
      if (svg) {
        const loaded = await loadImageFile(new Blob([file], { type: 'image/svg+xml' }));
        image = { levels: [loaded.source], width: loaded.width, height: loaded.height, vector: true };
      } else {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        if (bmp.width * bmp.height > MAX_PIXELS) {
          bmp.close();
          if (token === this.token) this.error.set(this.i18n.t('aig.err.big', { max: MAX_PIXELS / 1_000_000 }));
          return;
        }
        image = { levels: [bmp], width: bmp.width, height: bmp.height, vector: false };
      }
      if (token !== this.token) return close(image);
      this.release();
      this.source.set(image);
      this.fileName.set(file.name);
    } catch {
      if (token === this.token) this.error.set(this.i18n.t('aig.err.decode', { name: file.name }));
    } finally {
      if (token === this.token) this.loading.set(false);
    }
  }

  private release(): void {
    const current = this.source();
    if (current) close(current);
  }

  private patch(change: Partial<IconSettings>): void {
    this.status.set('');
    this.settings.update((s) => ({ ...s, ...change }));
  }
  protected setName(name: string): void {
    this.patch({ name: name.slice(0, MAX_NAME) });
  }
  protected setBackground(background: string): void {
    if (validHexColor(background)) this.patch({ background });
  }
  protected setTransparent(transparent: boolean): void {
    this.patch({ transparent });
  }
  protected setMargin(v: string): void {
    const n = Math.round(Number(v));
    if (Number.isFinite(n)) this.patch({ margin: Math.min(MAX_MARGIN, Math.max(0, n)) });
  }
  protected setFit(fit: Fit): void {
    this.patch({ fit });
  }
  protected setPlatform(p: Platform, on: boolean): void {
    this.status.set('');
    this.chosen.update((c) => ({ ...c, [p]: on }));
  }
  protected clearAll(): void {
    this.token++;
    this.release();
    this.source.set(null);
    this.fileName.set('');
    this.loading.set(false);
    this.error.set('');
    this.status.set('');
  }

  protected restoreShared(data: ShareData): void {
    // i valori sono già validati dallo schema del link
    const next: Record<string, unknown> = { ...this.settings() };
    for (const key of Object.keys(DEFAULT_SETTINGS)) if (data[key] !== undefined) next[key] = data[key];
    this.settings.set(next as unknown as IconSettings);
    this.chosen.update((c) => {
      const out = { ...c };
      for (const p of PLATFORMS) if (typeof data[p] === 'boolean') out[p] = data[p];
      return out;
    });
  }

  protected async download(): Promise<void> {
    const src = this.source();
    const platforms = this.selected();
    if (!src || platforms.length === 0 || this.working()) return;
    this.working.set(true);
    this.error.set('');
    this.status.set('');
    const settings = this.settings();
    const canvas = document.createElement('canvas');
    try {
      const { zipSync, zlibSync } = await import('fflate');
      const pngs = new Map<string, Uint8Array>();
      for (const spec of platforms.flatMap((p) => iconSpecs(p))) {
        const ctx = drawIcon(canvas, spec, src, settings);
        pngs.set(
          spec.path,
          spec.opaque ? encodeRgbPng(ctx.getImageData(0, 0, spec.width, spec.height).data, spec.width, spec.height, zlibSync) : await canvasPng(canvas),
        );
        if (this.destroyed) return;
      }
      const files = packageFiles(platforms, pngs, settings);
      // le immagini sono già compresse: solo archiviazione
      saveBytes(zipSync(files, { level: 0 }), this.i18n.lang() === 'en' ? 'app-icons.zip' : 'icone-app.zip', 'application/zip');
      this.status.set(this.i18n.t('aig.done', { count: Object.keys(files).length }));
    } catch {
      this.error.set(this.i18n.t('aig.err.build'));
    } finally {
      canvas.width = 0;
      this.working.set(false);
    }
  }
}
