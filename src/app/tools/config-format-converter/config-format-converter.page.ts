// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { Icon } from '../../shared/icon';
import { IoPanel } from '../../shared/io-panel';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, SegmentOption } from '../../shared/segmented';
import { ShareLink, applyShare, snapshotShare } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  ConvertResult, DEFAULT_OPTIONS, EXTENSIONS, FORMATS, FORMAT_LABEL, Format, Indent, convertConfig, formatFromFileName, offsetOfLine,
} from './config-format-converter';
import { CFC_DICTIONARIES } from './config-format-converter.i18n';
import { SHARE_SCHEMA } from './config-format-converter.share';

const MAX_FILE = 5 * 1024 * 1024;
const SAMPLES: Record<Format, string> = {
  json: '{\n  "name": "rrstudio",\n  "debug": false,\n  "server": { "host": "localhost", "ports": [80, 443] }\n}\n',
  toml: '# Configurazione\nname = "rrstudio"\ndebug = false\n\n[server]\nhost = "localhost"\nports = [80, 443]\n',
  ini: '; Configurazione\nname = rrstudio\ndebug = false\n\n[server]\nhost = localhost\nports[0] = 80\nports[1] = 443\n',
  properties: '# Configurazione\nname = rrstudio\ndebug = false\nserver.host = localhost\nserver.ports[0] = 80\nserver.ports[1] = 443\n',
  env: '# Configurazione\nNAME=rrstudio\nDEBUG=false\nSERVER__HOST=localhost\nSERVER__PORTS__0=80\nSERVER__PORTS__1=443\n',
};

interface ErrorInfo {
  text: string;
  line?: number;
}

@Component({
  selector: 'app-config-format-converter',
  imports: [ShareLink, Icon, IoPanel, PrivacyNote, Segmented, CopyButton, FileDrop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './config-format-converter.page.html',
  styleUrl: './config-format-converter.page.scss',
})
export class ConfigFormatConverterPage {
  protected readonly i18n = inject(I18nService);
  private readonly inputEl = viewChild<ElementRef<HTMLTextAreaElement>>('inputEl');

  protected readonly from = signal<Format>('toml');
  protected readonly to = signal<Format>('json');
  protected readonly indent = signal<Indent>(DEFAULT_OPTIONS.indent);
  protected readonly nest = signal(DEFAULT_OPTIONS.nest);
  protected readonly types = signal(DEFAULT_OPTIONS.types);
  protected readonly unicodeEscape = signal(DEFAULT_OPTIONS.unicodeEscape);
  protected readonly upperKeys = signal(DEFAULT_OPTIONS.upperKeys);
  protected readonly input = signal('');
  protected readonly fileError = signal('');

  protected readonly formats = computed<SegmentOption<Format>[]>(() => FORMATS.map((f) => ({ value: f, label: FORMAT_LABEL[f] })));
  protected readonly indents = computed<SegmentOption<Indent>[]>(() => [
    { value: '2', label: this.i18n.t('cfc.indent.2') },
    { value: '4', label: this.i18n.t('cfc.indent.4') },
    { value: 'tab', label: this.i18n.t('cfc.indent.tab') },
  ]);
  protected readonly fromFlat = computed(() => this.from() !== 'json' && this.from() !== 'toml');

  protected readonly result = computed<ConvertResult | null>(() => {
    const text = this.input();
    if (text.trim() === '') return null;
    return convertConfig(text, this.from(), this.to(), {
      indent: this.indent(), nest: this.nest(), types: this.types(), unicodeEscape: this.unicodeEscape(), upperKeys: this.upperKeys(),
    });
  });
  protected readonly output = computed(() => {
    const r = this.result();
    return r?.ok ? r.text : '';
  });
  protected readonly error = computed<ErrorInfo | null>(() => {
    const file = this.fileError();
    if (file) return { text: file };
    const r = this.result();
    if (!r || r.ok) return null;
    const fmt = FORMAT_LABEL[r.stage === 'parse' ? this.from() : this.to()];
    const head = this.i18n.t(r.stage === 'parse' ? 'cfc.err.parse' : 'cfc.err.write', { fmt });
    const msg = this.i18n.t('cfc.e.' + r.code, { p: r.param ?? '' });
    if (r.line !== undefined && r.stage === 'parse') return { line: r.line, text: `${head}. ${this.i18n.t('cfc.err.at', { line: r.line, msg })}` };
    return { text: `${head}. ${msg.charAt(0).toUpperCase()}${msg.slice(1)}` };
  });
  protected readonly warnings = computed(() => {
    const r = this.result();
    return r?.ok ? r.warnings.map((w) => this.i18n.t('cfc.warn.' + w.code, { path: w.path })) : [];
  });
  protected readonly note = computed(() =>
    this.result()?.ok ? this.i18n.t('cfc.ok', { from: FORMAT_LABEL[this.from()], to: FORMAT_LABEL[this.to()] }) : '',
  );
  protected readonly inputMeta = computed(() => this.meta(this.input()));
  protected readonly outputMeta = computed(() => this.meta(this.output()));

  // Link di condivisione: solo le impostazioni, mai il testo (può contenere segreti)
  protected readonly shareSchema = SHARE_SCHEMA;
  private readonly shared = {
    from: this.from, to: this.to, indent: this.indent, nest: this.nest, types: this.types, unicodeEscape: this.unicodeEscape, upperKeys: this.upperKeys,
  };
  protected readonly shareState = (): ShareData => snapshotShare(this.shared);
  protected restoreShared(data: ShareData): void {
    applyShare(data, this.shared);
  }

  constructor() {
    this.i18n.register(CFC_DICTIONARIES);
  }

  private meta(text: string): string {
    if (text === '') return '';
    return this.i18n.t('cfc.meta', { lines: text.split('\n').length, chars: text.length });
  }

  protected onInput(e: Event): void {
    this.fileError.set('');
    this.input.set((e.target as HTMLTextAreaElement).value);
  }

  protected swap(): void {
    const out = this.output();
    const f = this.from();
    this.from.set(this.to());
    this.to.set(f);
    if (out) this.input.set(out);
  }

  protected loadSample(): void {
    this.fileError.set('');
    this.input.set(SAMPLES[this.from()].replace('Configurazione', this.i18n.lang() === 'it' ? 'Configurazione' : 'Configuration'));
  }

  protected clear(): void {
    this.fileError.set('');
    this.input.set('');
  }

  protected async onFile(file: File): Promise<void> {
    this.fileError.set('');
    if (file.size > MAX_FILE) {
      this.fileError.set(this.i18n.t('cfc.err.tooBig'));
      return;
    }
    try {
      const text = await file.text();
      const f = formatFromFileName(file.name);
      if (f) this.from.set(f);
      this.input.set(text);
    } catch {
      this.fileError.set(this.i18n.t('cfc.err.read'));
    }
  }

  protected download(): void {
    const mime = this.to() === 'json' ? 'application/json' : 'text/plain';
    saveBytes(new TextEncoder().encode(this.output()), `converted.${EXTENSIONS[this.to()]}`, `${mime};charset=utf-8`);
  }

  protected goToError(): void {
    const line = this.error()?.line;
    const el = this.inputEl()?.nativeElement;
    if (!line || !el) return;
    const at = offsetOfLine(this.input(), line);
    el.focus();
    el.setSelectionRange(at, Math.min(at + 1, this.input().length));
  }
}
