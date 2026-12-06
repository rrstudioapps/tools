// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes, safeFileName } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import { SHARE_SCHEMA } from './image-base64.share';
import { I64_DICTIONARIES } from './image-base64.i18n';
import {
  ImageDecodeError, MAX_IMAGE_BYTES, base64Length, buildSnippets, decodeImageText, encodeImage, extensionFor, formatBytes,
  overheadPercent, readDimensions, type ImageMime,
} from './image-base64';

type Mode = 'encode' | 'decode';

interface Loaded {
  name: string;
  bytes: Uint8Array;
  mime: ImageMime;
  base64: string;
  dataUrl: string;
  declaredMime: string | null;
}

@Component({
  selector: 'app-image-base64',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './image-base64.page.html',
  styleUrl: './image-base64.page.scss',
})
export class ImageBase64Page {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('encode');
  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'encode', label: this.i18n.t('i64.mode.encode') },
    { value: 'decode', label: this.i18n.t('i64.mode.decode') },
  ]);
  protected readonly maxLabel = formatBytes(MAX_IMAGE_BYTES);
  protected readonly alt = signal('image');

  // --- immagine -> testo ---
  protected readonly encoded = signal<Loaded | null>(null);
  protected readonly encError = signal('');
  // --- testo -> immagine ---
  protected readonly text = signal('');
  protected readonly decoded = signal<Loaded | null>(null);
  protected readonly decError = signal('');

  protected readonly previewUrl = signal('');
  /** Dimensioni in pixel: dall'intestazione o, per gli altri formati, dal caricamento dell'anteprima. */
  private readonly measured = signal<{ width: number; height: number } | null>(null);

  protected readonly current = computed(() => (this.mode() === 'encode' ? this.encoded() : this.decoded()));
  protected readonly dims = computed(() => {
    const c = this.current();
    if (!c) return '';
    const d = readDimensions(c.bytes, c.mime) ?? this.measured();
    return d ? `${d.width} × ${d.height} px` : '';
  });
  protected readonly originalSize = computed(() => formatBytes(this.current()?.bytes.length ?? 0));
  protected readonly encodedSize = computed(() => formatBytes(base64Length(this.current()?.bytes.length ?? 0)));
  protected readonly overhead = computed(() => {
    const n = this.current()?.bytes.length ?? 0;
    return overheadPercent(n, base64Length(n));
  });
  protected readonly snippets = computed(() => {
    const e = this.encoded();
    return e ? buildSnippets(e.dataUrl, this.alt()) : null;
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ mode: this.mode(), alt: this.alt().slice(0, 80) });
  protected restoreShared(data: ShareData): void {
    const s = data as Partial<Record<string, unknown>>;
    if (s['mode'] === 'encode' || s['mode'] === 'decode') this.setMode(s['mode']);
    if (typeof s['alt'] === 'string') this.alt.set(s['alt']);
  }

  constructor() {
    this.i18n.register(I64_DICTIONARIES);
    inject(DestroyRef).onDestroy(() => this.revoke());
  }

  protected setMode(m: Mode): void {
    this.mode.set(m);
    this.refreshPreview();
  }

  protected async onFile(file: File): Promise<void> {
    this.encError.set('');
    if (file.size > MAX_IMAGE_BYTES) {
      this.encoded.set(null);
      this.encError.set(this.i18n.t('i64.err.tooBig', { max: this.maxLabel }));
      this.refreshPreview();
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const r = encodeImage(bytes);
      this.encoded.set({ name: file.name, bytes, ...r, declaredMime: null });
      if (this.alt() === 'image' || this.alt() === '') this.alt.set(file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'image');
    } catch (e) {
      this.encoded.set(null);
      this.encError.set(this.errorText(e));
    }
    this.refreshPreview();
  }

  protected setText(value: string): void {
    this.text.set(value);
    this.decError.set('');
    if (value.trim() === '') {
      this.decoded.set(null);
    } else {
      try {
        const d = decodeImageText(value);
        this.decoded.set({ name: 'image.' + extensionFor(d.mime), bytes: d.bytes, mime: d.mime, base64: '', dataUrl: '', declaredMime: d.declaredMime });
      } catch (e) {
        this.decoded.set(null);
        this.decError.set(this.errorText(e));
      }
    }
    this.refreshPreview();
  }

  protected clear(): void {
    if (this.mode() === 'encode') {
      this.encoded.set(null);
      this.encError.set('');
    } else {
      this.text.set('');
      this.decoded.set(null);
      this.decError.set('');
    }
    this.refreshPreview();
  }

  protected download(): void {
    const d = this.decoded();
    if (d) saveBytes(d.bytes, safeFileName(d.name, 'image'), d.mime);
  }

  protected onPreviewLoad(img: HTMLImageElement): void {
    if (img.naturalWidth > 0) this.measured.set({ width: img.naturalWidth, height: img.naturalHeight });
  }

  private errorText(e: unknown): string {
    const code = e instanceof ImageDecodeError ? e.code : 'notImage';
    return this.i18n.t('i64.err.' + code, { max: this.maxLabel });
  }

  private refreshPreview(): void {
    this.revoke();
    this.measured.set(null);
    const c = this.current();
    if (c) this.previewUrl.set(URL.createObjectURL(new Blob([c.bytes as BlobPart], { type: c.mime })));
  }

  private revoke(): void {
    const u = this.previewUrl();
    if (u) URL.revokeObjectURL(u);
    this.previewUrl.set('');
  }
}
