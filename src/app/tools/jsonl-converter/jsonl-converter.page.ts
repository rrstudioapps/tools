// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { Segmented, type SegmentOption } from '../../shared/segmented';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import {
  JsonlError, JsonlReader, MAX_BYTES, detectFormat, fieldStats, outputFileName, parseCsv, parseJson, parseJsonl, toCsv, toJsonArray, toJsonl,
  type CsvDelimiter, type FieldStat, type InputFormat, type LineError, type OutputFormat, type Parsed,
} from './jsonl-converter';
import { JNL_DICTIONARIES } from './jsonl-converter.i18n';
import { SHARE_SCHEMA } from './jsonl-converter.share';

type Toggle = 'typed' | 'nested' | 'flatten' | 'neutralize' | 'pretty';
type Failure = { code: 'size' | 'read' | 'records' | 'columns' | 'json'; detail?: LineError };

const PREVIEW_CHARS = 100_000;
const HEAD_BYTES = 64 * 1024;
const FORMATS: readonly OutputFormat[] = ['jsonl', 'json', 'csv'];
const MIME: Record<OutputFormat, string> = { jsonl: 'application/x-ndjson', json: 'application/json', csv: 'text/csv' };

@Component({
  selector: 'app-jsonl-converter',
  imports: [CopyButton, FileDrop, PrivacyNote, Segmented, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './jsonl-converter.page.html',
  styleUrl: './jsonl-converter.page.scss',
})
export class JsonlConverterPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal('');
  protected readonly file = signal<File | null>(null);
  protected readonly from = signal<InputFormat | 'auto'>('auto');
  private readonly chosen = signal<OutputFormat | null>(null);
  protected readonly delimiter = signal<CsvDelimiter>(',');
  protected readonly toggles = signal<Record<Toggle, boolean>>({ typed: true, nested: true, flatten: true, neutralize: true, pretty: true });
  private readonly typed = computed(() => this.toggles().typed);
  private readonly nested = computed(() => this.toggles().nested);

  private readonly parsed = signal<(Parsed & { format: InputFormat }) | null>(null);
  private readonly failure = signal<Failure | null>(null);
  /** Percentuale letta di un file JSONL, null se non si sta leggendo. */
  protected readonly progress = signal<number | null>(null);
  /** Contatore delle letture: una lettura superata si ferma e non scrive nulla. */
  private token = 0;

  protected readonly formats = FORMATS;
  protected readonly formatOptions: SegmentOption<OutputFormat>[] = [
    { value: 'jsonl', label: 'JSONL' },
    { value: 'json', label: 'JSON' },
    { value: 'csv', label: 'CSV' },
  ];
  protected readonly detected = computed(() => this.parsed()?.format ?? null);
  /** Uscita scelta, altrimenti la più utile per l'ingresso: JSONL → JSON, il resto → JSONL. */
  protected readonly to = computed<OutputFormat>(() => this.chosen() ?? (this.detected() === 'jsonl' || this.detected() === null ? 'json' : 'jsonl'));
  protected readonly inputToggles = computed<Toggle[]>(() => (this.from() === 'csv' || this.detected() === 'csv' ? ['typed', 'nested'] : []));
  protected readonly outputToggles = computed<Toggle[]>(() => (this.to() === 'csv' ? ['flatten', 'neutralize'] : this.to() === 'json' ? ['pretty'] : []));

  private readonly built = computed<{ text: string; failure: Failure | null }>(() => {
    const p = this.parsed();
    if (!p || p.records.length === 0) return { text: '', failure: null };
    const t = this.toggles();
    try {
      const to = this.to();
      const text =
        to === 'jsonl' ? toJsonl(p.records) : to === 'json' ? toJsonArray(p.records, t.pretty) : toCsv(p.records, { delimiter: this.delimiter(), flatten: t.flatten, neutralize: t.neutralize });
      return { text, failure: null };
    } catch (e) {
      return { text: '', failure: { code: e instanceof JsonlError ? e.code : 'read' } };
    }
  });
  protected readonly output = computed(() => this.built().text);
  protected readonly preview = computed(() => this.output().slice(0, PREVIEW_CHARS));
  protected readonly truncated = computed(() => this.output().length > PREVIEW_CHARS);
  protected readonly errorText = computed(() => {
    const f = this.failure() ?? this.built().failure;
    if (!f) return '';
    const text = this.i18n.t('jnl.err.' + f.code);
    return f.detail ? `${text} ${this.lineText(f.detail)}` : text;
  });
  protected readonly errorCount = computed(() => this.parsed()?.errorCount ?? 0);
  protected readonly lineErrors = computed(() => (this.parsed()?.errors ?? []).map((e) => this.lineText(e)));
  protected readonly stats = computed(() => {
    const p = this.parsed();
    return p && p.records.length > 0 ? fieldStats(p.records) : null;
  });
  protected readonly summary = computed(() => {
    const p = this.parsed();
    return p ? this.i18n.t('jnl.summary', { format: p.format.toUpperCase(), records: p.records.length, errors: p.errorCount }) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => ({ from: this.from(), to: this.to(), delimiter: this.delimiter(), ...this.toggles() });

  constructor() {
    this.i18n.register(JNL_DICTIONARIES);
    effect((onCleanup) => {
      const source = this.file() ?? this.input();
      const from = this.from();
      const csv = { typed: this.typed(), nested: this.nested() };
      const token = ++this.token;
      this.progress.set(null);
      if (typeof source === 'string' && source.trim() === '') {
        this.parsed.set(null);
        this.failure.set(null);
        return;
      }
      // piccola attesa: non si rilegge tutto a ogni tasto
      const timer = setTimeout(() => void this.load(token, source, from, csv), 150);
      onCleanup(() => clearTimeout(timer));
    });
  }

  private async load(token: number, source: File | string, from: InputFormat | 'auto', csv: { typed: boolean; nested: boolean }): Promise<void> {
    let parsed: (Parsed & { format: InputFormat }) | null = null;
    let failure: Failure | null = null;
    try {
      const size = typeof source === 'string' ? source.length : source.size;
      if (size > MAX_BYTES) failure = { code: 'size' };
      else if (typeof source === 'string') {
        const format = from === 'auto' ? detectFormat(source) : from;
        parsed = { ...(format === 'jsonl' ? parseJsonl(source) : format === 'json' ? parseJson(source) : await parseCsv(source, csv)), format };
      } else {
        const format = from === 'auto' ? detectFormat(await source.slice(0, HEAD_BYTES).text(), source.name, size <= HEAD_BYTES) : from;
        if (format === 'jsonl') {
          const result = await this.readJsonl(token, source);
          if (result) parsed = { ...result, format };
        } else {
          const text = await source.text();
          parsed = { ...(format === 'json' ? parseJson(text) : await parseCsv(text, csv)), format };
        }
      }
    } catch (e) {
      failure = e instanceof JsonlError ? { code: e.code, detail: e.detail } : { code: 'read' };
    }
    if (token !== this.token) return;
    this.progress.set(null);
    this.parsed.set(parsed);
    this.failure.set(failure);
  }

  /** Legge un file JSONL a pezzi, lasciando respirare l'interfaccia; null se la lettura è superata. */
  private async readJsonl(token: number, file: File): Promise<Parsed | null> {
    const reader = new JsonlReader();
    const stream = file.stream().getReader();
    const decoder = new TextDecoder();
    let read = 0;
    try {
      for (;;) {
        const { done, value } = await stream.read();
        if (token !== this.token) return null;
        if (done) break;
        read += value.byteLength;
        reader.push(decoder.decode(value, { stream: true }));
        this.progress.set(Math.round((read / file.size) * 100));
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      reader.push(decoder.decode());
      return reader.end();
    } finally {
      void stream.cancel();
    }
  }

  private lineText(e: LineError): string {
    const reason = this.i18n.t('jnl.code.' + e.code);
    if (!e.line) return reason;
    return e.column ? this.i18n.t('jnl.at.column', { line: e.line, column: e.column, reason }) : this.i18n.t('jnl.at.line', { line: e.line, reason });
  }

  protected typesText(f: FieldStat): string {
    return Object.entries(f.types)
      .map(([type, n]) => `${this.i18n.t('jnl.type.' + type)} ${n}`)
      .join(', ');
  }

  protected onFile(file: File): void {
    // il risultato precedente non va mostrato (né scaricato) col nome del file nuovo
    this.parsed.set(null);
    this.failure.set(null);
    this.input.set('');
    this.file.set(file);
  }

  protected onInput(value: string): void {
    this.file.set(null);
    this.input.set(value);
  }

  protected setFrom(value: string): void {
    this.from.set(value as InputFormat | 'auto');
  }

  protected setTo(value: OutputFormat): void {
    this.chosen.set(value);
  }

  protected setDelimiter(value: string): void {
    this.delimiter.set(value as CsvDelimiter);
  }

  protected setToggle(key: Toggle, value: boolean): void {
    this.toggles.update((t) => ({ ...t, [key]: value }));
  }

  protected clear(): void {
    this.file.set(null);
    this.input.set('');
  }

  protected download(): void {
    const text = this.output();
    if (!text) return;
    const to = this.to();
    saveBytes(new TextEncoder().encode(text), outputFileName(this.file()?.name ?? '', to), `${MIME[to]};charset=utf-8`);
  }

  protected restoreShared(data: ShareData): void {
    const { from, to, delimiter, ...rest } = data;
    if (typeof from === 'string') this.setFrom(from);
    if (typeof to === 'string') this.setTo(to as OutputFormat);
    if (typeof delimiter === 'string') this.setDelimiter(delimiter);
    this.toggles.update((t) => ({ ...t, ...(rest as Partial<Record<Toggle, boolean>>) }));
  }
}
