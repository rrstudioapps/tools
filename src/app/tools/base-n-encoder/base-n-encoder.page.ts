// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { RouterLink } from '@angular/router';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  LINE_WIDTHS, MAX_BYTES, VARIANTS, bytesToUtf8, decode, encode, encodeBase16, lineWidthOption, parseHexInput,
  type CodecError, type Variant,
} from './base-n-encoder';
import { BNE_DICTIONARIES } from './base-n-encoder.i18n';
import { SHARE_SCHEMA } from './base-n-encoder.share';

type Mode = 'encode' | 'decode';
type Kind = 'text' | 'hex';

/** Anteprima: oltre questo numero di caratteri il resto si copia o si scarica senza mostrarlo. */
const PREVIEW_MAX = 200_000;

interface Output {
  text: string;
  bytes: Uint8Array | null;
  notUtf8: boolean;
  inBytes: number;
}

interface Snapshot {
  mode: Mode; variant: Variant; inKind: Kind; outKind: Kind; pad: boolean; wrap: boolean; lineWidth: number;
  text: string; file: Uint8Array | null;
}

@Component({
  selector: 'app-base-n-encoder',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './base-n-encoder.page.html',
  styleUrl: './base-n-encoder.page.scss',
})
export class BaseNEncoderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly mode = signal<Mode>('encode');
  protected readonly variant = signal<Variant>('base32');
  protected readonly variants = VARIANTS;
  protected readonly inKind = signal<Kind>('text');
  protected readonly outKind = signal<Kind>('text');
  protected readonly pad = signal(true);
  protected readonly wrap = signal(false);
  protected readonly lineWidth = signal(0);
  protected readonly lineOptions = LINE_WIDTHS;
  protected readonly text = signal('');
  protected readonly file = signal<Uint8Array | null>(null);
  protected readonly fileName = signal('');
  protected readonly fileError = signal('');

  protected readonly output = signal<Output | null>(null);
  protected readonly error = signal<CodecError | null>(null);

  protected readonly modes = computed<SegmentOption<Mode>[]>(() => [
    { value: 'encode', label: this.i18n.t('bne.mode.encode') },
    { value: 'decode', label: this.i18n.t('bne.mode.decode') },
  ]);
  protected readonly inKinds = computed<SegmentOption<Kind>[]>(() => [
    { value: 'text', label: this.i18n.t('bne.in.text') },
    { value: 'hex', label: this.i18n.t('bne.in.hex') },
  ]);
  protected readonly outKinds = computed<SegmentOption<Kind>[]>(() => [
    { value: 'text', label: this.i18n.t('bne.in.text') },
    { value: 'hex', label: this.i18n.t('bne.in.hex') },
  ]);

  protected readonly hasPadOption = computed(() => this.mode() === 'encode' && (this.variant() === 'base32' || this.variant() === 'base32hex'));
  protected readonly hasWrapOption = computed(() => this.mode() === 'encode' && this.variant() === 'ascii85');

  protected readonly errorMessage = computed(() => {
    const e = this.error();
    return e ? this.i18n.t('bne.err.' + e.error, { pos: e.pos ?? 0, char: e.char ?? '' }) : '';
  });

  protected readonly preview = computed(() => {
    const o = this.output();
    if (!o) return '';
    return o.text.length > PREVIEW_MAX ? o.text.slice(0, PREVIEW_MAX) : o.text;
  });
  protected readonly truncated = computed(() => (this.output()?.text.length ?? 0) > PREVIEW_MAX);
  protected readonly previewMax = PREVIEW_MAX;

  protected readonly stats = computed(() => {
    const o = this.output();
    if (!o) return '';
    return this.mode() === 'encode'
      ? this.i18n.t('bne.out.stats', { inBytes: o.inBytes, outChars: o.text.length })
      : this.i18n.t('bne.out.stats.decode', { outBytes: o.bytes?.length ?? 0 });
  });

  // Link di condivisione: solo le impostazioni e il testo (mai il file)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    mode: this.mode, variant: this.variant, inKind: this.inKind, outKind: this.outKind,
    pad: this.pad, wrap: this.wrap, lineWidth: this.lineWidth, text: this.text,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
    this.lineWidth.update(lineWidthOption);
    this.removeFile();
  }

  private seq = 0;

  constructor() {
    this.i18n.register(BNE_DICTIONARIES);
    // Ricalcola a ogni cambio di impostazioni o dati; la parte asincrona (SHA-256) non blocca i signal.
    effect(() => {
      const snap: Snapshot = {
        mode: this.mode(), variant: this.variant(), inKind: this.inKind(), outKind: this.outKind(),
        pad: this.pad(), wrap: this.wrap(), lineWidth: this.lineWidth(), text: this.text(), file: this.file(),
      };
      untracked(() => void this.run(snap));
    });
  }

  private async run(s: Snapshot): Promise<void> {
    const id = ++this.seq;
    let result: { output: Output | null; error: CodecError | null };
    if (s.mode === 'encode') {
      let bytes: Uint8Array;
      if (s.file) bytes = s.file;
      else if (s.inKind === 'hex') {
        const h = parseHexInput(s.text);
        if (!h.ok) {
          if (id === this.seq) this.setResult(null, h);
          return;
        }
        bytes = h.value;
      } else bytes = new TextEncoder().encode(s.text);
      if (bytes.length === 0) result = { output: null, error: null };
      else {
        const r = await encode(s.variant, bytes, { pad: s.pad, wrap: s.wrap, lineWidth: s.lineWidth });
        result = r.ok ? { output: { text: r.value, bytes: null, notUtf8: false, inBytes: bytes.length }, error: null } : { output: null, error: r };
      }
    } else if (s.text.trim() === '') result = { output: null, error: null };
    else {
      const r = await decode(s.variant, s.text);
      if (!r.ok) result = { output: null, error: r };
      else {
        const utf8 = s.outKind === 'text' ? bytesToUtf8(r.value) : null;
        const asText = s.outKind === 'text' && utf8 !== null;
        result = {
          output: {
            text: asText ? utf8 : encodeBase16(r.value).replace(/(..)(?!$)/g, '$1 '),
            bytes: r.value, notUtf8: s.outKind === 'text' && utf8 === null, inBytes: s.text.length,
          },
          error: null,
        };
      }
    }
    if (id === this.seq) this.setResult(result.output, result.error);
  }

  private setResult(output: Output | null, error: CodecError | null): void {
    this.output.set(output);
    this.error.set(error);
  }

  protected setMode(m: Mode): void {
    this.mode.set(m);
    this.removeFile();
    this.fileError.set('');
  }

  /** Cresce a ogni file scelto o tolto: una lettura superata (anche da un cambio di operazione) si scarta. */
  private loadId = 0;

  protected async onFile(f: File): Promise<void> {
    const id = ++this.loadId;
    this.fileError.set('');
    try {
      if (this.mode() === 'decode') {
        if (f.size > MAX_BYTES * 2) return this.fileError.set(this.i18n.t('bne.file.toobig'));
        const content = await f.text();
        if (id === this.loadId) this.text.set(content);
        return;
      }
      if (f.size > MAX_BYTES) return this.fileError.set(this.i18n.t('bne.file.toobig'));
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (id !== this.loadId) return;
      this.file.set(bytes);
      this.fileName.set(f.name);
    } catch {
      if (id !== this.loadId) return;
      this.fileError.set(this.i18n.t('bne.file.error'));
    }
  }

  protected removeFile(): void {
    this.loadId++;
    this.file.set(null);
    this.fileName.set('');
  }

  protected clear(): void {
    this.text.set('');
    this.removeFile();
    this.fileError.set('');
  }

  protected download(): void {
    const o = this.output();
    if (!o) return;
    if (this.mode() === 'decode' && o.bytes) saveBytes(o.bytes, 'decoded.bin', 'application/octet-stream');
    else saveBytes(new TextEncoder().encode(o.text), `${this.variant()}.txt`, 'text/plain');
  }
}
