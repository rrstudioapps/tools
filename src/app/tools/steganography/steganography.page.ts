// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  ENCRYPTION_OVERHEAD, MAX_FILE_BYTES, MAX_PIXELS, StegoError, decodePng, encodePng, hideText, isPng, outputName, revealText, textCapacity,
  type Pixels, type StegoErrorCode,
} from './steganography';
import { STG_DICTIONARIES } from './steganography.i18n';
import { SHARE_SCHEMA } from './steganography.share';

type Mode = 'hide' | 'reveal';
type PageError = StegoErrorCode | 'type' | 'tooBig' | 'failed';

/** Pixel di un'immagine qualsiasi: i PNG si leggono senza canvas (salvo quelli interlacciati). */
async function readImage(file: File, mode: Mode): Promise<Pixels> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (isPng(bytes)) {
    try {
      return decodePng(bytes);
    } catch (error) {
      if (mode === 'reveal' || !(error instanceof StegoError && error.code === 'unsupported')) throw error;
    }
  } else if (mode === 'reveal') {
    throw new StegoError('notPng');
  }
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new StegoError('unsupported');
  try {
    const { width, height } = bitmap;
    if (width * height > MAX_PIXELS) throw new StegoError('tooManyPixels');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    context.drawImage(bitmap, 0, 0);
    return { width, height, data: new Uint8Array(context.getImageData(0, 0, width, height).data.buffer) };
  } finally {
    bitmap.close();
  }
}

/** Lascia disegnare «Elaborazione…» prima dei calcoli sincroni. */
const paint = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 30));

@Component({
  selector: 'app-steganography',
  imports: [FileDrop, PrivacyNote, ShareLink, Segmented, CopyButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './steganography.page.html',
  styleUrl: './steganography.page.scss',
})
export class SteganographyPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('hide');
  protected readonly image = signal<{ name: string; pixels: Pixels } | null>(null);
  protected readonly text = signal('');
  protected readonly password = signal('');
  protected readonly showPassword = signal(false);
  protected readonly busy = signal<'' | 'loading' | 'working'>('');
  private readonly errorCode = signal<PageError | null>(null);
  protected readonly output = signal<{ bytes: Uint8Array; name: string; url: string } | null>(null);
  protected readonly found = signal<{ text: string; encrypted: boolean } | null>(null);
  /** Cambia quando cambiano i dati: il risultato in lavorazione viene scartato. */
  private run = 0;
  /** Come `run`, per la lettura dell'immagine: scrivere il testo nel frattempo non la annulla. */
  private loadRun = 0;

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'hide', label: this.i18n.t('stg.mode.hide') },
    { value: 'reveal', label: this.i18n.t('stg.mode.reveal') },
  ]);
  private readonly visibleCapacity = computed(() => {
    const image = this.image();
    return image ? textCapacity(image.pixels, false) : 0;
  });
  protected readonly capacity = computed(() => {
    // la cifratura toglie un numero fisso di byte: non serve ricontare i pixel a ogni tasto
    return this.password() === '' ? this.visibleCapacity() : Math.max(0, this.visibleCapacity() - ENCRYPTION_OVERHEAD);
  });
  protected readonly used = computed(() => new TextEncoder().encode(this.text()).length);
  protected readonly tooLong = computed(() => this.image() !== null && this.used() > this.capacity());
  protected readonly errorText = computed(() => {
    const code = this.errorCode();
    if (!code) return '';
    const max = code === 'tooManyPixels' ? MAX_PIXELS / 1_000_000 : MAX_FILE_BYTES / 1024 / 1024;
    return this.i18n.t('stg.err.' + code, { max });
  });
  protected readonly outputSize = computed(() => {
    const bytes = this.output()?.bytes.length ?? 0;
    return new Intl.NumberFormat(this.i18n.locale(), { maximumFractionDigits: 1 }).format(bytes / 1024) + ' kB';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ mode: this.mode() });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['mode'] === 'hide' || s['mode'] === 'reveal') this.setMode(s['mode']);
  }

  constructor() {
    this.i18n.register(STG_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => {
      this.run++;
      this.loadRun++;
      this.dropResult();
    });
  }

  private dropResult(): void {
    const output = this.output();
    if (output) URL.revokeObjectURL(output.url);
    this.output.set(null);
    this.found.set(null);
  }

  private invalidate(): void {
    this.run++;
    if (this.busy() === 'working') this.busy.set('');
    this.errorCode.set(null);
    this.dropResult();
  }

  protected setMode(mode: Mode): void {
    if (mode === this.mode()) return;
    this.mode.set(mode);
    this.clear();
  }

  protected clear(): void {
    this.invalidate();
    this.loadRun++;
    this.busy.set('');
    this.image.set(null);
    this.text.set('');
    this.password.set('');
    this.showPassword.set(false);
  }

  protected setText(value: string): void {
    this.invalidate();
    this.text.set(value);
  }

  protected setPassword(value: string): void {
    this.invalidate();
    this.password.set(value);
  }

  protected async load(file: File): Promise<void> {
    this.invalidate();
    this.image.set(null);
    this.busy.set('');
    const run = ++this.loadRun;
    if (file.size > MAX_FILE_BYTES) {
      this.errorCode.set('tooBig');
      return;
    }
    this.busy.set('loading');
    try {
      await paint();
      const pixels = await readImage(file, this.mode());
      if (run === this.loadRun) this.image.set({ name: file.name, pixels });
    } catch (error) {
      if (run !== this.loadRun) return;
      const code = error instanceof StegoError ? error.code : 'failed';
      // in lettura «unsupported» è il PNG interlacciato, altrove un'immagine che il browser non apre
      this.errorCode.set(code === 'unsupported' && this.mode() === 'hide' ? 'type' : code);
    } finally {
      if (run === this.loadRun) this.busy.set('');
    }
  }

  protected async execute(event: Event): Promise<void> {
    event.preventDefault();
    const image = this.image();
    if (!image || this.busy()) return;
    this.invalidate();
    const run = this.run;
    this.busy.set('working');
    try {
      await paint();
      if (this.mode() === 'hide') {
        const hidden = await hideText(image.pixels, this.text(), this.password());
        if (run !== this.run) return;
        const bytes = encodePng(hidden);
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' }));
        this.output.set({ bytes, url, name: outputName(image.name, this.i18n.t('stg.suffix')) });
      } else {
        const found = await revealText(image.pixels, this.password());
        if (run === this.run) this.found.set(found);
      }
    } catch (error) {
      if (run === this.run) this.errorCode.set(error instanceof StegoError ? error.code : 'failed');
    } finally {
      if (run === this.run) this.busy.set('');
    }
  }

  protected download(): void {
    const output = this.output();
    if (output) saveBytes(output.bytes, output.name, 'image/png');
  }
}
