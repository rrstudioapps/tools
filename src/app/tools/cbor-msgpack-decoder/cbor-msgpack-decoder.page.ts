// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { bytesToBase64 } from '../../shared/base64';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  CodecError, MAX_BYTES, bytesToHex, decode, diagnostic, encodeJson, parseInput, toJson,
  type Encoding, type Format, type Warning,
} from './cbor-msgpack-decoder';
import { CBM_DICTIONARIES } from './cbor-msgpack-decoder.i18n';
import { SHARE_SCHEMA } from './cbor-msgpack-decoder.share';

type Direction = 'decode' | 'encode';

interface Decoded {
  size: number;
  count: number;
  /** Codifica del testo letto; vuota per i file. */
  encoding: 'hex' | 'base64' | '';
  json: string;
  diag: string;
  warnings: Warning[];
}

interface Encoded {
  bytes: Uint8Array;
  hex: string;
  base64: string;
}

/** Oltre questa lunghezza a schermo si mostra solo l'inizio (la copia resta completa). */
const SHOWN = 100_000;

const EXAMPLE_HEX = {
  cbor: 'a3646e616d6563416461636b65794401020304647768656ec11a514b67b0',
  msgpack: '82a7636f6d70616374c3a6736368656d6100',
};
const EXAMPLE_JSON = '{\n  "name": "Ada",\n  "id": 42,\n  "tags": ["a", "b"],\n  "active": true\n}';

@Component({
  selector: 'app-cbor-msgpack-decoder',
  imports: [ShareLink, PrivacyNote, CopyButton, Segmented, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cbor-msgpack-decoder.page.html',
  styleUrl: './cbor-msgpack-decoder.page.scss',
})
export class CborMsgpackDecoderPage {
  protected readonly i18n = inject(I18nService);

  protected readonly dir = signal<Direction>('decode');
  protected readonly format = signal<Format>('cbor');
  protected readonly encoding = signal<Encoding>('auto');
  protected readonly input = signal('');
  protected readonly jsonInput = signal('');
  protected readonly file = signal<{ name: string; bytes: Uint8Array } | null>(null);
  protected readonly fileError = signal('');
  private loadId = 0;

  protected readonly dirs = computed<SegmentOption<Direction>[]>(() => [
    { value: 'decode', label: this.i18n.t('cbm.dir.decode') },
    { value: 'encode', label: this.i18n.t('cbm.dir.encode') },
  ]);
  protected readonly formats: SegmentOption<Format>[] = [
    { value: 'cbor', label: 'CBOR' },
    { value: 'msgpack', label: 'MessagePack' },
  ];

  protected readonly decoded = computed<{ value: Decoded | null; error: CodecError | null }>(() => {
    const file = this.file();
    const text = this.input();
    if (this.dir() !== 'decode' || (!file && !text.trim())) return { value: null, error: null };
    try {
      const src = file ? { bytes: file.bytes, encoding: '' as const } : parseInput(text, this.encoding());
      const nodes = decode(src.bytes, this.format());
      const json = toJson(nodes);
      return {
        value: {
          size: src.bytes.length,
          count: nodes.length,
          encoding: src.encoding,
          json: json.text,
          diag: nodes.map(diagnostic).join(',\n'),
          warnings: json.warnings,
        },
        error: null,
      };
    } catch (e) {
      if (e instanceof CodecError) return { value: null, error: e };
      throw e;
    }
  });

  protected readonly encoded = computed<{ value: Encoded | null; error: CodecError | null }>(() => {
    const text = this.jsonInput();
    if (this.dir() !== 'encode' || !text.trim()) return { value: null, error: null };
    try {
      const bytes = encodeJson(text, this.format());
      return { value: { bytes, hex: bytesToHex(bytes), base64: bytesToBase64(bytes) }, error: null };
    } catch (e) {
      if (e instanceof CodecError) return { value: null, error: e };
      throw e;
    }
  });

  protected readonly errorText = computed(() => {
    const e = this.dir() === 'decode' ? this.decoded().error : this.encoded().error;
    return e ? this.i18n.t('cbm.err.' + e.code, { at: e.at }) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ dir: this.dir(), format: this.format(), enc: this.encoding() });

  constructor() {
    this.i18n.register(CBM_DICTIONARIES);
  }

  protected restoreShared(data: ShareData): void {
    const { dir, format, enc } = data;
    if (dir === 'decode' || dir === 'encode') this.dir.set(dir);
    if (format === 'cbor' || format === 'msgpack') this.format.set(format);
    if (enc === 'auto' || enc === 'hex' || enc === 'base64') this.encoding.set(enc);
  }

  protected setInput(text: string): void {
    this.loadId++;
    this.file.set(null);
    this.fileError.set('');
    this.input.set(text);
  }

  protected async onFile(f: File): Promise<void> {
    const id = ++this.loadId;
    this.fileError.set('');
    this.file.set(null);
    this.input.set('');
    this.dir.set('decode');
    if (f.size > MAX_BYTES) {
      this.fileError.set(this.i18n.t('cbm.err.too-large'));
      return;
    }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (id === this.loadId) this.file.set({ name: f.name, bytes });
    } catch {
      if (id === this.loadId) this.fileError.set(this.i18n.t('cbm.err.file'));
    }
  }

  protected example(): void {
    if (this.dir() === 'decode') {
      this.encoding.set('auto');
      this.setInput(EXAMPLE_HEX[this.format()]);
    } else this.jsonInput.set(EXAMPLE_JSON);
  }

  protected clear(): void {
    if (this.dir() === 'decode') this.setInput('');
    else this.jsonInput.set('');
  }

  protected shown(text: string): string {
    return text.length > SHOWN ? `${text.slice(0, SHOWN)}…` : text;
  }

  protected isCut(text: string): boolean {
    return text.length > SHOWN;
  }

  protected download(bytes: Uint8Array): void {
    saveBytes(bytes, `data.${this.format() === 'cbor' ? 'cbor' : 'msgpack'}`, `application/${this.format() === 'cbor' ? 'cbor' : 'vnd.msgpack'}`);
  }
}
