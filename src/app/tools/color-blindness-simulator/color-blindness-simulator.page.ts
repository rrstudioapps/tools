// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, PLATFORM_ID, computed, effect, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  CVD_TYPES, MAX_PALETTE, findConfusions, fitSize, outputName, parsePalette, simulateHex, simulatePixels, type CvdType,
} from './color-blindness-simulator';
import { CBS_DICTIONARIES } from './color-blindness-simulator.i18n';
import { SHARE_SCHEMA } from './color-blindness-simulator.share';

type Mode = 'palette' | 'image';

/** Lato massimo dell'immagine elaborata e scaricata. */
const MAX_SIDE = 2000;
const MAX_FILE_BYTES = 40 * 1024 * 1024;
const EXAMPLE = '#d62728\n#2ca02c\n#1f77b4\n#ff7f0e\n#9467bd';

@Component({
  selector: 'app-color-blindness-simulator',
  imports: [CopyButton, FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './color-blindness-simulator.page.html',
  styleUrl: './color-blindness-simulator.page.scss',
})
export class ColorBlindnessSimulatorPage {
  protected readonly i18n = inject(I18nService);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly originalRef = viewChild<ElementRef<HTMLCanvasElement>>('original');
  private readonly simulatedRef = viewChild<ElementRef<HTMLCanvasElement>>('simulated');

  protected readonly types = CVD_TYPES;
  protected readonly mode = signal<Mode>('palette');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'palette', label: this.i18n.t('cbs.mode.palette') },
    { value: 'image', label: this.i18n.t('cbs.mode.image') },
  ]);
  protected readonly type = signal<CvdType>('deutan');
  protected readonly typeOptions = computed<SegmentOption<CvdType>[]>(() =>
    CVD_TYPES.map((value) => ({ value, label: this.i18n.t('cbs.type.' + value) })),
  );

  // palette
  protected readonly colors = signal(EXAMPLE);
  protected readonly palette = computed(() => parsePalette(this.colors()));
  protected readonly rows = computed(() =>
    this.palette().colors.map((hex) => ({ hex, seen: CVD_TYPES.map((type) => ({ type, hex: simulateHex(hex, type) })) })),
  );
  protected readonly confusions = computed(() => findConfusions(this.palette().colors));
  protected readonly report = computed(() => {
    const lines = this.rows().map((r) => [r.hex, ...r.seen.map((s) => `${this.i18n.t('cbs.type.' + s.type)} ${s.hex}`)].join(' · '));
    const pairs = this.confusions().map((c) => `${this.i18n.t('cbs.type.' + c.type)}: ${c.a} / ${c.b}`);
    return [...lines, '', ...(pairs.length ? pairs : [this.i18n.t('cbs.conf.none')])].join('\n');
  });
  protected readonly paletteError = computed(() => {
    const p = this.palette();
    if (p.invalid.length) return this.i18n.t('cbs.err.colors', { list: p.invalid.join(', ') });
    if (p.truncated) return this.i18n.t('cbs.err.tooMany', { n: MAX_PALETTE });
    return '';
  });

  // immagine
  protected readonly image = signal<{ name: string; w: number; h: number; data: ImageData } | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal('');
  private request = 0;

  // Link di condivisione: solo palette e impostazioni, mai l'immagine
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = { mode: this.mode, colors: this.colors, type: this.type };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(CBS_DICTIONARIES);
    // ridisegna quando cambiano immagine o tipo, o quando i canvas tornano in pagina
    effect(() => {
      const img = this.image();
      const original = this.originalRef()?.nativeElement;
      const simulated = this.simulatedRef()?.nativeElement;
      const type = this.type();
      if (!this.browser || !img || !original || !simulated) return;
      draw(original, img.data);
      draw(simulated, new ImageData(simulatePixels(img.data.data, type), img.data.width, img.data.height));
    });
  }

  protected async onFile(file: File): Promise<void> {
    const request = ++this.request;
    this.error.set('');
    if (file.size > MAX_FILE_BYTES) {
      this.fail('cbs.err.tooBig');
      return;
    }
    this.loading.set(true);
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      try {
        if (request !== this.request) return;
        const size = fitSize(bitmap.width, bitmap.height, MAX_SIDE);
        const canvas = document.createElement('canvas');
        canvas.width = size.w;
        canvas.height = size.h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('canvas');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bitmap, 0, 0, size.w, size.h);
        this.image.set({ name: file.name, w: size.w, h: size.h, data: ctx.getImageData(0, 0, size.w, size.h) });
        canvas.width = canvas.height = 0;
      } finally {
        bitmap.close();
      }
    } catch {
      if (request === this.request) this.fail('cbs.err.decode');
    } finally {
      if (request === this.request) this.loading.set(false);
    }
  }

  private fail(key: string): void {
    this.image.set(null);
    this.loading.set(false);
    this.error.set(this.i18n.t(key));
  }

  protected removeImage(): void {
    this.request++;
    this.image.set(null);
    this.loading.set(false);
    this.error.set('');
  }

  protected download(): void {
    const canvas = this.simulatedRef()?.nativeElement;
    const img = this.image();
    if (!canvas || !img) return;
    const name = outputName(img.name, this.i18n.t('cbs.file.' + this.type()));
    canvas.toBlob((blob) => {
      if (blob) saveBytes(blob, name, 'image/png');
    }, 'image/png');
  }

  protected setExample(): void {
    this.colors.set(EXAMPLE);
  }

  protected num(v: number): string {
    return v.toLocaleString(this.i18n.locale(), { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  }
}

function draw(canvas: HTMLCanvasElement, data: ImageData): void {
  canvas.width = data.width;
  canvas.height = data.height;
  canvas.getContext('2d')?.putImageData(data, 0, 0);
}
