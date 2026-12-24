// SPDX-License-Identifier: AGPL-3.0-or-later
// © 2026 rrstudio — rrstudio Tools
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { CopyButton } from '../../shared/copy-button';
import { saveBytes } from '../../shared/download';
import { FileDrop } from '../../shared/file-drop';
import { PrivacyNote } from '../../shared/privacy-note';
import { ShareLink } from '../../shared/share-link';
import type { ShareData } from '../../shared/share-state';
import type { Delimiter } from '../csv-json-converter/convert-io';
import {
  CsvSqlError, DIALECTS, MAX_BATCH, MAX_BYTES, buildSql, readCsv, sqlFileName,
  type CsvData, type DateOrder, type Dialect, type NameStyle, type Options, type Result,
} from './csv-to-sql';
import { C2S_DICTIONARIES } from './csv-to-sql.i18n';
import { SHARE_SCHEMA } from './csv-to-sql.share';

type ErrorCode = CsvSqlError['code'] | 'size' | 'read';
type Toggle = 'header' | 'infer' | 'create' | 'emptyAsNull';

const PREVIEW_CHARS = 100_000;
const DELIMITERS: readonly (Delimiter | 'auto')[] = ['auto', ',', ';', '\t', '|'];
const DEFAULTS: Options = { dialect: 'postgresql', table: '', header: true, infer: true, create: true, emptyAsNull: true, batch: 100, names: 'keep', dates: 'dmy' };

@Component({
  selector: 'app-csv-to-sql',
  imports: [CopyButton, FileDrop, PrivacyNote, ShareLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './csv-to-sql.page.html',
  styleUrl: './csv-to-sql.page.scss',
})
export class CsvToSqlPage {
  protected readonly i18n = inject(I18nService);

  protected readonly input = signal('');
  /** Nome del file caricato; il suo testo non va nella casella se è grande. */
  protected readonly fileName = signal('');
  protected readonly delimiter = signal<Delimiter | 'auto'>('auto');
  protected readonly options = signal<Options>({ ...DEFAULTS });
  private readonly data = signal<CsvData | null>(null);
  private readonly readError = signal<ErrorCode | null>(null);
  /** Contatore delle letture: una lettura superata non deve sovrascrivere quella nuova. */
  private token = 0;
  private fileToken = 0;
  private readonly fileError = signal<ErrorCode | null>(null);
  /** Il testo di un file grande non si scrive nella casella (quello incollato resta dov'è). */
  protected readonly hiddenInput = signal(false);

  protected readonly dialects = DIALECTS;
  protected readonly delimiters = DELIMITERS;
  protected readonly maxBatch = MAX_BATCH;
  protected readonly toggles: readonly Toggle[] = ['header', 'infer', 'create', 'emptyAsNull'];
  protected readonly shownInput = computed(() => (this.hiddenInput() ? '' : this.input()));

  private readonly built = computed<{ result: Result | null; error: ErrorCode | null }>(() => {
    const data = this.data();
    if (!data) return { result: null, error: this.fileError() ?? this.readError() };
    try {
      return { result: buildSql(data, this.options()), error: null };
    } catch (e) {
      return { result: null, error: e instanceof CsvSqlError ? e.code : 'read' };
    }
  });
  protected readonly result = computed(() => this.built().result);
  protected readonly errorText = computed(() => {
    const e = this.built().error;
    return e ? this.i18n.t('c2s.err.' + e) : '';
  });
  protected readonly sql = computed(() => this.result()?.sql ?? '');
  protected readonly preview = computed(() => this.sql().slice(0, PREVIEW_CHARS));
  protected readonly truncated = computed(() => this.sql().length > PREVIEW_CHARS);
  protected readonly summary = computed(() => {
    const r = this.result();
    return r ? this.i18n.t('c2s.summary', { rows: r.rows, columns: r.columns.length }) : '';
  });

  protected readonly shareSchema = SHARE_SCHEMA;
  protected readonly shareState = (): ShareData => {
    const { table: _table, ...rest } = this.options();
    return { ...rest, delimiter: this.delimiter() };
  };

  constructor() {
    this.i18n.register(C2S_DICTIONARIES);
    effect(() => {
      const text = this.input();
      const delimiter = this.delimiter();
      void this.parse(text, delimiter);
    });
  }

  private async parse(text: string, delimiter: Delimiter | 'auto'): Promise<void> {
    const token = ++this.token;
    let data: CsvData | null = null;
    let error: ErrorCode | null = null;
    if (text.trim() !== '') {
      if (text.length > MAX_BYTES) error = 'size';
      else {
        try {
          data = await readCsv(text, delimiter);
        } catch (e) {
          error = e instanceof CsvSqlError ? e.code : 'read';
        }
      }
    }
    if (token !== this.token) return;
    this.data.set(data);
    this.readError.set(error);
  }

  protected async onFile(file: File): Promise<void> {
    const token = this.reset();
    this.fileName.set(file.name);
    if (file.size > MAX_BYTES) {
      this.fileError.set('size');
      return;
    }
    try {
      const text = await file.text();
      if (token !== this.fileToken) return;
      this.hiddenInput.set(text.length > PREVIEW_CHARS);
      this.input.set(text);
      // il nome della tabella, se non scelto, viene dal nome del file
      if (!this.options().table) this.set('table', file.name.replace(/\.[^.]*$/, '').replaceAll('.', '_'));
    } catch {
      if (token === this.fileToken) this.fileError.set('read');
    }
  }

  protected onInput(value: string): void {
    this.reset();
    this.input.set(value);
  }

  /** Scarta il file caricato o in lettura; restituisce il contatore per la lettura successiva. */
  private reset(): number {
    this.fileName.set('');
    this.fileError.set(null);
    this.hiddenInput.set(false);
    this.input.set('');
    return ++this.fileToken;
  }

  protected set<K extends keyof Options>(key: K, value: Options[K]): void {
    this.options.update((o) => ({ ...o, [key]: value }));
  }

  protected setDialect(value: string): void {
    this.set('dialect', value as Dialect);
  }

  protected setNames(value: string): void {
    this.set('names', value as NameStyle);
  }

  protected setDates(value: string): void {
    this.set('dates', value as DateOrder);
  }

  protected setDelimiter(value: string): void {
    this.delimiter.set(value as Delimiter | 'auto');
  }

  protected setBatch(value: string): void {
    const n = Math.floor(Number(value));
    if (n >= 1) this.set('batch', Math.min(MAX_BATCH, n));
  }

  protected delimiterLabel(d: Delimiter | 'auto'): string {
    if (d === 'auto') return this.i18n.t('c2s.delim.auto');
    if (d === '\t') return this.i18n.t('c2s.delim.tab');
    return this.i18n.t(d === ',' ? 'c2s.delim.comma' : d === ';' ? 'c2s.delim.semi' : 'c2s.delim.pipe');
  }

  protected clear(): void {
    this.reset();
    this.set('table', '');
  }

  protected download(): void {
    const sql = this.sql();
    if (sql) saveBytes(new TextEncoder().encode(sql), sqlFileName(this.options().table), 'application/sql;charset=utf-8');
  }

  protected restoreShared(data: ShareData): void {
    const { delimiter, ...rest } = data;
    this.options.update((o) => ({ ...o, ...(rest as Partial<Options>) }));
    if (typeof delimiter === 'string') this.setDelimiter(delimiter);
  }
}
